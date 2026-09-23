const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { stopManagedProcess, isAlive } = require('../electron/services/nativeService');
const { shellInvocation } = require('../electron/services/buildVerificationService');
const { isExecutableFile } = require('../electron/services/environmentService');
const { run } = require('../electron/services/commandRunner');
const { RuntimeOrchestrator } = require('../electron/services/runtimeOrchestrator');
const { runtimeTarget, usable } = require('../scripts/prepare-native-runtime-mac');

const root = path.resolve(__dirname, '..');

test('desktop package exposes Windows and macOS build targets', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['dist:win'].includes('--win'), true);
  assert.equal(pkg.scripts['dist:mac'].includes('--mac'), true);
  assert.match(pkg.scripts['dist:win'], /runtime:prepare:win/);
  assert.match(pkg.scripts['dist:mac'], /runtime:prepare:mac/);
  assert.match(pkg.scripts['dist:mac:local'], /identity=-/);
  assert.match(pkg.scripts['dist:mac:local'], /notarize=false/);
  assert.equal(pkg.build.electronDist, undefined);
  assert.deepEqual(pkg.build.mac.target, ['dmg', 'zip']);
  assert.equal(pkg.build.mac.forceCodeSigning, true);
  assert.equal(pkg.build.mac.hardenedRuntime, true);
  assert.equal(pkg.build.mac.notarize, true);
  assert.equal(pkg.build.mac.entitlements, 'electron/entitlements.mac.plist');
  assert.equal(pkg.build.mac.entitlementsInherit, 'electron/entitlements.mac.plist');
  const entitlements = fs.readFileSync(path.join(root, pkg.build.mac.entitlements), 'utf8');
  assert.match(entitlements, /com\.apple\.security\.cs\.allow-jit/);
  assert.doesNotMatch(entitlements, /com\.apple\.security\.get-task-allow/);
  assert.equal(pkg.build.win.artifactName, 'web-mcp-assistant-setup-${version}-windows-${arch}.${ext}');
  assert.equal(pkg.build.mac.artifactName, 'web-mcp-assistant-setup-${version}-mac-${arch}.${ext}');
  assert.deepEqual(pkg.build.mac.extraResources[0].filter, [
    'tools/darwin-${arch}/**/*',
    'tools/openai-tunnel-client/**/*',
    'native-python/darwin-${arch}/**/*',
    '!**/__pycache__/**/*',
    '!**/*.pyc'
  ]);
  for (const resources of [pkg.build.extraResources, pkg.build.win.extraResources, pkg.build.mac.extraResources]) {
    assert.ok(resources[0].filter.includes('!**/__pycache__/**/*'));
    assert.ok(resources[0].filter.includes('!**/*.pyc'));
  }
  const paths = fs.readFileSync(path.join(root, 'electron/paths.js'), 'utf8');
  assert.match(paths, /process\.platform === 'win32'/);
  assert.match(paths, /darwin-\$\{process\.arch\}/);
  assert.match(paths, /'bin', 'python3'/);
  const windowsRuntime = fs.readFileSync(path.join(root, 'scripts/prepare-native-runtime.ps1'), 'utf8');
  assert.match(windowsRuntime, /\$PythonVersion = "3\.12\.10"/);
  assert.match(windowsRuntime, /\$ExpectedSha256 = "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"/);
  const windowsBuild = fs.readFileSync(path.join(root, 'scripts/build.ps1'), 'utf8');
  assert.match(windowsBuild, /npm\.cmd run dist:win/);
  const testRunner = fs.readFileSync(path.join(root, 'scripts/run-python-tests.js'), 'utf8');
  assert.match(testRunner, /native-python', 'win-x64', 'python\.exe'/);
  assert.match(testRunner, /`darwin-\$\{process\.arch\}`/);
  const main = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
  assert.match(main, /function applyLoginItemSettings[\s\S]*if \(!app\.isPackaged\) return false;/);
  assert.match(main, /if \(settings\.load\(\)\.startWithWindows\) applyLoginItemSettings\(true\);/);
  const environment = fs.readFileSync(path.join(root, 'electron/services/environmentService.js'), 'utf8');
  assert.match(environment, /--version'\], \{ allowFailure: true, env: \{ \.\.\.process\.env, PATH: desktopPath\(\) \} \}/);
  const runner = fs.readFileSync(path.join(root, 'electron/services/commandRunner.js'), 'utf8');
  assert.match(runner, /taskkill\.exe.*'\/T'.*'\/F'/);
  assert.match(runner, /process\.kill\(detached \? -child\.pid : child\.pid, 'SIGTERM'\)/);
});

test('macOS portable runtime paths are architecture-specific and runnable', () => {
  assert.equal(runtimeTarget(root, 'arm64'), path.join(root, 'resources/native-python/darwin-arm64'));
  assert.equal(runtimeTarget(root, 'x64'), path.join(root, 'resources/native-python/darwin-x64'));
  if (process.platform === 'darwin') {
    const current = path.join(runtimeTarget(root, process.arch), 'bin/python3');
    if (fs.existsSync(current)) assert.equal(usable(current, process.arch), true);
  }
});

test('build verification selects the native command shell', () => {
  assert.deepEqual(shellInvocation('npm test', 'win32'), { executable: 'cmd.exe', args: ['/d', '/s', '/c', 'npm test'] });
  assert.deepEqual(shellInvocation('npm test', 'darwin'), { executable: process.env.SHELL || '/bin/sh', args: ['-lc', 'npm test'] });
});

test('command timeouts reject once and terminate the process', async () => {
  await assert.rejects(
    run(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { timeoutMs: 30 }),
    (error) => error.timedOut === true
  );
});

test('managed child processes stop on the current platform', async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
  assert.equal(isAlive(child.pid), true);
  assert.equal(await stopManagedProcess(child.pid), true);
  assert.equal(isAlive(child.pid), false);
});

test('bundled tools must be executable on macOS', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-executable-'));
  const file = path.join(directory, 'tool');
  try {
    fs.writeFileSync(file, '#!/bin/sh\n');
    fs.chmodSync(file, 0o644);
    assert.equal(isExecutableFile(file), process.platform === 'win32');
    fs.chmodSync(file, 0o755);
    assert.equal(isExecutableFile(file), true);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('blank paths never become workspace or authorized-root access', async () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-workspace-'));
  const regularFile = path.join(workspace, 'not-a-directory.txt');
  fs.writeFileSync(regularFile, 'file');
  let current = { workspace, authorizedRoots: [], mcpPort: 18765, healthPort: 18081, permissionMode: 'safe' };
  const orchestrator = new RuntimeOrchestrator({
    settings: { load: () => current, save: (patch) => (current = { ...current, ...patch }) },
    secrets: {}, environment: {}, log: { info() {}, error() {} }, emitProgress() {}
  });
  orchestrator.native.status = async () => false;
  orchestrator.snapshot = async () => current;
  try {
    await assert.rejects(() => orchestrator.switchWorkspace('   '), /请选择一个存在的工作目录/);
    await assert.rejects(() => orchestrator.switchWorkspace(regularFile), /请选择一个存在的工作目录/);
    await orchestrator.updateAuthorizedRoots(['', '   ']);
    assert.deepEqual(current.authorizedRoots, []);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});
