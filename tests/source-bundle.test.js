const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');

test('required bundled runtime artifacts exist', () => {
  const required = [
    'resources/coding-tools-mcp/coding_tools_mcp/server.py',
    'resources/coding-tools-mcp/LICENSE',
    'resources/coding-tools-mcp/NOTICE',
    'resources/tools/tunnel-client.exe',
    'resources/tools/darwin-arm64/tunnel-client',
    'resources/tools/darwin-x64/tunnel-client',
    'resources/tools/openai-tunnel-client/LICENSE',
    'resources/tools/openai-tunnel-client/NOTICE',
    'resources/tools/rg.exe',
    'resources/tools/fd.exe',
    'resources/coding-tools-mcp/python_vendor/pypdf/__init__.py',
    'resources/coding-tools-mcp/python_vendor/jwt/__init__.py'
  ];
  for (const relative of required) assert.equal(fs.existsSync(path.join(root, relative)), true, relative);
});

test('bundled Tunnel clients match the reviewed OpenAI v0.0.14 binaries', () => {
  const crypto = require('node:crypto');
  const expected = {
    'resources/tools/tunnel-client.exe': 'fcc85a69ec0ad82518e4f8964f60c45e31787957782a0fc9c1b0c44e82d61b9b',
    'resources/tools/darwin-arm64/tunnel-client': '309fd85da5a8c2ca8dae920deea8ac10a4d7934ed18ac46e7df0c200139cc9c5',
    'resources/tools/darwin-x64/tunnel-client': '89478d1d58350818275b852169745e1af0e18c02ff9b5b46d50df22018c95be9'
  };
  for (const [relative, digest] of Object.entries(expected)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, relative))).digest('hex'), digest);
  }
  const checksums = fs.readFileSync(path.join(root, 'resources/tools/openai-tunnel-client/SHA256SUMS.txt'), 'utf8');
  assert.match(checksums, /^784ab8da7b5a88f0109f1fd8aaf0a1c86067430b896dddf307ef7e3cc49fa1a5  tunnel-client-v0\.0\.14-windows-amd64\.zip$/m);
  assert.match(checksums, /^b540493c5bdbcdbb755700c8e2e16597e28b1569e425007e0f73111047bd6a64  tunnel-client-v0\.0\.14-darwin-arm64\.zip$/m);
  assert.match(checksums, /^75e10be774184fb42189e347b16eb6bc9fb0780135d8af714d34e30ce068dc53  tunnel-client-v0\.0\.14-darwin-amd64\.zip$/m);
});

test('obsolete container runtime files are not bundled', () => {
  assert.equal(fs.existsSync(path.join(root, 'electron/services/dockerService.js')), false);
  assert.equal(fs.existsSync(path.join(root, 'resources/coding-tools-mcp/Dockerfile')), false);
});

test('private runtime state is not bundled from the source checkout', () => {
  assert.equal(fs.existsSync(path.join(root, 'resources/coding-tools-mcp/.coding-tools')), false);
});

test('portable Python does not contain a second stale coding_tools_mcp implementation', () => {
  const duplicate = path.join(root, 'resources/native-python/win-x64/Lib/site-packages/coding_tools_mcp');
  assert.equal(fs.existsSync(path.join(duplicate, '__init__.py')), false);
  assert.equal(fs.existsSync(path.join(duplicate, 'server.py')), false);
  assert.equal(fs.existsSync(path.join(duplicate, 'transport_http.py')), false);
});

test('portable Python isolated path loads the single bundled coding_tools_mcp source', () => {
  const python = path.join(root, 'resources/native-python/win-x64/python.exe');
  if (!fs.existsSync(python)) return; // Worktrees/CI intentionally do not contain ignored portable runtime files.
  const pth = fs.readFileSync(path.join(root, 'resources/native-python/win-x64/python312._pth'), 'utf8');
  assert.match(pth, /\.\.\\\.\.\\coding-tools-mcp\\python_vendor/);
  assert.match(pth, /\.\.\\\.\.\\coding-tools-mcp/);
  if (process.platform !== 'win32') return;
  const result = spawnSync(python, ['-m', 'coding_tools_mcp', '--help'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Serve workspace-confined coding tools over MCP/);
});
