const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { freePort } = require('../electron/services/healthService');
const { pythonStatus } = require('../electron/services/environmentService');
const { LocalMcpClient } = require('../electron/services/localMcpClient');
const { probeMcp } = require('../electron/services/runtimeOrchestrator');
const { stopManagedProcess } = require('../electron/services/nativeService');

const root = path.resolve(__dirname, '..');

test('real HTTP MCP creates, reads and modifies a workspace file', async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-file-e2e-'));
  const python = await pythonStatus();
  assert.equal(python.installed, true);
  const port = await freePort(21000, 0);
  const token = 'local-runtime-e2e-token';
  const child = spawn(python.launchCommand || python.command, [
    ...python.prefixArgs,
    '-B', '-m', 'coding_tools_mcp', '--workspace', workspace,
    '--host', '127.0.0.1', '--port', String(port), '--permission-mode', 'safe'
  ], {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONDONTWRITEBYTECODE: '1',
      PYTHONPATH: [
        path.join(root, 'resources/coding-tools-mcp/python_vendor'),
        path.join(root, 'resources/coding-tools-mcp')
      ].join(path.delimiter),
      CODING_TOOLS_MCP_AUTH_MODE: 'bearer',
      CODING_TOOLS_MCP_AUTH_TOKEN: token,
      CODING_TOOLS_MCP_TOOL_MODE: 'smart',
      CODING_TOOLS_MCP_TELEMETRY: 'off'
    },
    stdio: 'ignore'
  });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 50 && !ready; attempt += 1) {
      ready = await probeMcp(port, token, workspace);
      if (!ready) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(ready, true);
    const client = new LocalMcpClient({ port, token });
    const tools = await client.discoverTools();
    assert.ok(tools.some((tool) => tool.name === 'agent_workflow'));
    await client.callTool('agent_workflow', {
      workflow: 'feature', phase: 'execute', objective: 'create file through HTTP MCP', isolation: 'off',
      files: [{ path: 'chatgpt-local-file.txt', content: 'created\n' }], verification: 'none'
    });
    assert.equal(fs.readFileSync(path.join(workspace, 'chatgpt-local-file.txt'), 'utf8'), 'created\n');
    await client.callTool('agent_workflow', {
      workflow: 'feature', phase: 'execute', objective: 'modify file through HTTP MCP', isolation: 'off',
      patch: '*** Begin Patch\n*** Update File: chatgpt-local-file.txt\n@@\n created\n+modified\n*** End Patch', verification: 'none'
    });
    assert.equal(fs.readFileSync(path.join(workspace, 'chatgpt-local-file.txt'), 'utf8'), 'created\nmodified\n');
  } finally {
    await stopManagedProcess(child.pid);
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});
