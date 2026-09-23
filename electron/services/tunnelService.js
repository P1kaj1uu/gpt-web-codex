const fs = require('node:fs');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { tunnelExecutable, tunnelLogFile, stateFile } = require('../paths');
const { readJson, updateJsonAtomic, ensureParent } = require('./jsonStore');
const { rotateLog } = require('./logService');
const { isAlive, stopManagedProcess } = require('./nativeService');
const { canConnect, tunnelClientStatus, desktopPath } = require('./environmentService');

function probeTunnelReady(port, timeout = 1000) {
  return new Promise((resolve) => {
    const request = http.get({ host: '127.0.0.1', port, path: '/readyz', timeout }, (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on('timeout', () => { request.destroy(); resolve(false); });
    request.on('error', () => resolve(false));
  });
}

function tunnelStateMatches(state, settings) {
  return state.tunnelId === settings.tunnelId
    && Number(state.tunnelHealthPort) === Number(settings.healthPort);
}

class TunnelService {
  constructor(log) {
    this.log = log;
  }

  async start(settings, runtimeApiKey, token, progress) {
    const executable = await tunnelClientStatus();
    if (!executable.installed) throw new Error(`缺少当前系统的 Tunnel 客户端：${tunnelExecutable()}`);
    if (!runtimeApiKey) throw new Error('请先保存 OpenAI Runtime API Key。');
    if (!settings.tunnelId) throw new Error('请先填写 OpenAI Tunnel ID。');
    await this.stop();
    progress('tunnel-start', 72, '正在连接 OpenAI MCP Tunnel');
    ensureParent(tunnelLogFile());
    rotateLog(tunnelLogFile());
    const output = fs.openSync(tunnelLogFile(), 'a');
    const env = {
      ...process.env,
      PATH: desktopPath(),
      CONTROL_PLANE_API_KEY: runtimeApiKey,
      MCP_RUNTIME_HEADER_VALUE: `Bearer ${token}`
    };
    const args = [
      'run',
      '--control-plane.tunnel-id', settings.tunnelId,
      '--control-plane.api-key', 'env:CONTROL_PLANE_API_KEY',
      '--health.listen-addr', `127.0.0.1:${settings.healthPort}`,
      '--mcp.server-url', `url=http://127.0.0.1:${settings.mcpPort}/mcp,channel=main`,
      '--mcp.extra-headers', 'Authorization: env:MCP_RUNTIME_HEADER_VALUE',
      '--mcp.discovery-extra-headers', 'Authorization: env:MCP_RUNTIME_HEADER_VALUE',
      '--log.file', tunnelLogFile()
    ];
    const proxyUrl = Object.prototype.hasOwnProperty.call(settings, 'effectiveProxyUrl')
      ? settings.effectiveProxyUrl
      : settings.proxyUrl;
    if (proxyUrl) args.push('--control-plane.http-proxy', proxyUrl);
    const child = spawn(executable.path, args, {
      detached: false,
      windowsHide: true,
      stdio: ['ignore', output, output],
      env
    });
    await new Promise((resolve, reject) => {
      child.once('spawn', resolve);
      child.once('error', reject);
    }).catch((error) => { fs.closeSync(output); throw error; });
    fs.closeSync(output);
    child.unref();
    try {
      updateJsonAtomic(stateFile(), (state) => ({
        ...state,
        tunnelPid: child.pid,
        tunnelId: settings.tunnelId,
        tunnelHealthPort: Number(settings.healthPort),
        tunnelStartedAt: new Date().toISOString()
      }));
      for (let index = 0; index < 30; index += 1) {
        if (await probeTunnelReady(settings.healthPort, 500)) {
          this.log.info('OpenAI Tunnel 已启动', { pid: child.pid, tunnelId: settings.tunnelId });
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      throw new Error(`Tunnel 已启动，但 ${settings.healthPort} 的 /readyz 未就绪。请检查网络、Tunnel 权限和日志。`);
    } catch (error) {
      await stopManagedProcess(child.pid).catch((cleanupError) => {
        this.log.error('Tunnel 启动失败后的进程清理也失败', { error: cleanupError.message });
      });
      if (isAlive(child.pid)) this.log.error('Tunnel 启动失败，且新进程未能完全退出', { pid: child.pid });
      try {
        updateJsonAtomic(stateFile(), (state) => state.tunnelPid === child.pid
          ? { ...state, tunnelPid: null, tunnelId: '', tunnelHealthPort: null }
          : state);
      } catch (cleanupError) {
        this.log.error('Tunnel 启动失败后的状态清理也失败', { error: cleanupError.message });
      }
      throw error;
    }
  }

  async stop() {
    const state = readJson(stateFile(), {});
    const alive = isAlive(state.tunnelPid);
    if (!alive) {
      updateJsonAtomic(stateFile(), (value) => ({ ...value, tunnelPid: null, tunnelId: '', tunnelHealthPort: null }));
      return false;
    }
    if (!(await stopManagedProcess(state.tunnelPid))) {
      throw new Error(`OpenAI Tunnel 进程 ${state.tunnelPid} 未能完全退出，已保留进程状态。`);
    }
    updateJsonAtomic(stateFile(), (value) => ({ ...value, tunnelPid: null, tunnelId: '', tunnelHealthPort: null }));
    return true;
  }

  async status(settings) {
    const state = readJson(stateFile(), {});
    return isAlive(state.tunnelPid)
      && tunnelStateMatches(state, settings)
      && await probeTunnelReady(settings.healthPort, 800);
  }
}

module.exports = { TunnelService, probeTunnelReady, tunnelStateMatches };
