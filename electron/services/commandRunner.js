const { spawn } = require('node:child_process');

function stopProcessTree(child, detached = false) {
  if (!child?.pid) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    killer.on('error', () => {});
    killer.unref();
  } else {
    try { process.kill(detached ? -child.pid : child.pid, 'SIGTERM'); } catch { child.kill(); }
  }
}

function run(command, args = [], options = {}) {
  return new Promise((resolve, reject) => {
    const { timeoutMs = 0, onOutput, allowFailure, maxOutputBytes = 8 * 1024 * 1024, ...spawnOptions } = options;
    const child = spawn(command, args, {
      windowsHide: true,
      shell: false,
      ...spawnOptions
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timeout;
    const append = (current, text) => `${current}${text}`.slice(-maxOutputBytes);
    const finish = (action, value) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      action(value);
    };
    child.stdout?.on('data', (chunk) => {
      const text = chunk.toString();
      stdout = append(stdout, text);
      onOutput?.('stdout', text);
    });
    child.stderr?.on('data', (chunk) => {
      const text = chunk.toString();
      stderr = append(stderr, text);
      onOutput?.('stderr', text);
    });
    if (timeoutMs > 0) {
      timeout = setTimeout(() => {
        stopProcessTree(child, spawnOptions.detached === true);
        finish(reject, Object.assign(new Error(`命令执行超时（${timeoutMs} ms）`), { code: -1, stdout, stderr, timedOut: true }));
      }, timeoutMs);
      timeout.unref?.();
    }
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code) => {
      const result = { code: code ?? -1, stdout, stderr };
      if (code === 0 || allowFailure) finish(resolve, result);
      else finish(reject, Object.assign(new Error(stderr.trim() || stdout.trim() || `${command} 执行失败（${code}）`), result));
    });
  });
}

module.exports = { run, stopProcessTree };
