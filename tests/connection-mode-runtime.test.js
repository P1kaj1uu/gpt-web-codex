const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { HealthService } = require('../electron/services/healthService');

function makeHealth({ workspaceExists = true, tunnelId = 'tunnel_demo', runtimeOwned = true, tunnelOwned = true } = {}) {
  let restartCalls = 0;
  let restartTunnelCalls = 0;
  const settings = {
    load: () => ({
      connectionMode: 'official',
      workspace: 'C:\\work',
      mcpPort: 18765,
      healthPort: 18081,
      tunnelId
    }),
    save: (patch) => patch
  };
  const secrets = {
    status: () => ({ runtimeApiKey: true, mcpAuthToken: true })
  };
  const environment = {
    inspect: async () => ({
      python: { installed: true, version: 'Python 3.12' },
      workspace: { exists: workspaceExists },
      tunnelClient: { installed: true },
      ports: { mcpListening: runtimeOwned, tunnelListening: tunnelOwned }
    })
  };
  const orchestrator = {
    native: { status: async () => runtimeOwned },
    tunnel: { status: async () => tunnelOwned },
    ensureToken: async () => 'token',
    restart: async () => { restartCalls += 1; return true; },
    restartTunnel: async () => { restartTunnelCalls += 1; return true; }
  };
  const health = new HealthService({ settings, secrets, environment, orchestrator });
  health.restartCalls = () => restartCalls;
  health.restartTunnelCalls = () => restartTunnelCalls;
  return health;
}

test('health always checks the official MCP and Tunnel chain', async () => {
  const report = await makeHealth().inspect();
  const ids = report.checks.map((item) => item.id);
  assert.equal(report.healthy, true);
  for (const id of ['runtime-key', 'tunnel-id', 'tunnel-client', 'tunnel-port', 'tunnel']) assert.ok(ids.includes(id));
  assert.ok(!ids.includes('bridge'));
});

test('repair does not restart services with an invalid workspace or Tunnel ID', async () => {
  const health = makeHealth({ workspaceExists: false, tunnelId: 'wrong-id' });
  const report = await health.repair();
  assert.deepEqual(report.unresolved, ['选择有效工作目录', '填写有效 Tunnel ID']);
  assert.equal(health.restartCalls(), 0);
});

test('repair leaves a healthy runtime alone and repairs only a failed Tunnel', async () => {
  const healthy = makeHealth();
  const healthyReport = await healthy.repair();
  assert.equal(healthy.restartCalls(), 0);
  assert.equal(healthy.restartTunnelCalls(), 0);
  assert.ok(healthyReport.actions.includes('当前服务已健康，无需重启'));

  const tunnelFailed = makeHealth({ tunnelOwned: false });
  await tunnelFailed.repair();
  assert.equal(tunnelFailed.restartCalls(), 0);
  assert.equal(tunnelFailed.restartTunnelCalls(), 1);
});

test('runtime orchestrator has no DOM Bridge channel', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '..', 'electron/services/runtimeOrchestrator.js'), 'utf8');
  assert.match(source, /this\.tunnel\.start/);
  assert.doesNotMatch(source, /this\.bridge|bridgeRunning|bridge-start|bridge-local/);
  assert.match(source, /fullyReady: runtimeRunning && tunnelRunning/);
});
