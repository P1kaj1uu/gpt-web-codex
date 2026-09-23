const fs = require('node:fs');
const net = require('node:net');
const { run } = require('./commandRunner');
const paths = require('../paths');
const { resolveProxy } = require('./proxyService');

function desktopPath() {
  const extra = process.platform === 'darwin' ? ['/opt/homebrew/bin', '/usr/local/bin'] : [];
  return [...extra, process.env.PATH || ''].filter(Boolean).join(require('node:path').delimiter);
}

function isExecutableFile(file) {
  try {
    fs.accessSync(file, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function commandExists(name) {
  const result = await run(process.platform === 'win32' ? 'where.exe' : 'which', [name], {
    allowFailure: true,
    env: { ...process.env, PATH: desktopPath() }
  });
  return result.code === 0;
}

function canConnect(host, port, timeout = 800) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.setTimeout(timeout);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function pythonStatus() {
  const candidates = [];
  if (isExecutableFile(paths.portablePython())) {
    const pythonw = pathForPythonw(paths.portablePython());
    candidates.push({ command: paths.portablePython(), launchCommand: fs.existsSync(pythonw) ? pythonw : paths.portablePython(), args: [] });
  }
  if (process.platform === 'win32') {
    if (await commandExists('py.exe')) candidates.push({ command: 'py.exe', launchCommand: await commandExists('pyw.exe') ? 'pyw.exe' : 'py.exe', args: ['-3'] });
    if (await commandExists('python.exe')) candidates.push({ command: 'python.exe', launchCommand: await commandExists('pythonw.exe') ? 'pythonw.exe' : 'python.exe', args: [] });
  } else {
    for (const command of ['python3', 'python']) {
      if (await commandExists(command)) candidates.push({ command, launchCommand: command, args: [] });
    }
  }
  for (const candidate of candidates) {
    const result = await run(candidate.command, [...candidate.args, '--version'], { allowFailure: true, env: { ...process.env, PATH: desktopPath() } });
    const output = `${result.stdout} ${result.stderr}`.trim();
    const match = output.match(/Python\s+(\d+)\.(\d+)\.(\d+)/i);
    const major = match ? Number(match[1]) : 0;
    const minor = match ? Number(match[2]) : 0;
    if (result.code === 0 && match && (major > 3 || (major === 3 && minor >= 11))) {
      return { installed: true, command: candidate.command, launchCommand: candidate.launchCommand, prefixArgs: candidate.args, version: match[0] };
    }
  }
  return { installed: false, command: '', launchCommand: '', prefixArgs: [], version: '' };
}

async function tunnelClientStatus() {
  if (isExecutableFile(paths.tunnelExecutable())) return { installed: true, path: paths.tunnelExecutable(), bundled: true };
  const command = process.platform === 'win32' ? 'tunnel-client.exe' : 'tunnel-client';
  return { installed: await commandExists(command), path: command, bundled: false };
}

function pathForPythonw(pythonPath) {
  return process.platform === 'win32'
    ? require('node:path').join(require('node:path').dirname(pythonPath), 'pythonw.exe')
    : pythonPath;
}

class EnvironmentService {
  async inspect(settings, options = {}) {
    let workspaceExists = false;
    try { workspaceExists = Boolean(settings.workspace && fs.statSync(settings.workspace).isDirectory()); } catch { /* missing or inaccessible */ }
    const [python, proxy, tunnelClient, mcpListening, tunnelListening] = await Promise.all([
      pythonStatus(),
      resolveProxy(settings, { force: options.forceProxy === true }).catch(() => ({ mode: settings.proxyMode, resolvedUrl: '', source: 'error', reachable: false })),
      tunnelClientStatus(),
      canConnect('127.0.0.1', settings.mcpPort),
      canConnect('127.0.0.1', settings.healthPort)
    ]);
    return {
      platform: process.platform,
      python,
      proxy: {
        mode: proxy.mode,
        configured: Boolean(proxy.resolvedUrl),
        reachable: proxy.reachable,
        url: proxy.resolvedUrl,
        source: proxy.source
      },
      tunnelClient,
      workspace: { configured: Boolean(settings.workspace), exists: workspaceExists },
      ports: { mcpListening, tunnelListening },
      nativePortableReady: fs.existsSync(paths.portablePython())
    };
  }

}

module.exports = { EnvironmentService, commandExists, canConnect, pythonStatus, tunnelClientStatus, desktopPath, isExecutableFile };
