const path = require('node:path');

function electronApp() {
  return require('electron').app;
}

function resourcesRoot() {
  if (!process.versions.electron) return path.resolve(__dirname, '..', 'resources');
  const app = electronApp();
  return app.isPackaged
    ? path.join(process.resourcesPath, 'resources')
    : path.join(app.getAppPath(), 'resources');
}

function dataRoot() {
  return electronApp().getPath('userData');
}

module.exports = {
  resourcesRoot,
  dataRoot,
  settingsFile: () => path.join(dataRoot(), 'settings.json'),
  secretsFile: () => path.join(dataRoot(), 'secrets.bin'),
  stateFile: () => path.join(dataRoot(), 'runtime-state.json'),
  notificationStateFile: () => path.join(dataRoot(), 'notification-state.json'),
  logFile: () => path.join(dataRoot(), 'logs', 'assistant.log'),
  mcpLogFile: () => path.join(dataRoot(), 'logs', 'mcp.log'),
  tunnelLogFile: () => path.join(dataRoot(), 'logs', 'tunnel.log'),
  tunnelExecutable: () => process.platform === 'win32'
    ? path.join(resourcesRoot(), 'tools', 'tunnel-client.exe')
    : path.join(resourcesRoot(), 'tools', `darwin-${process.arch}`, 'tunnel-client'),
  portablePython: () => process.platform === 'win32'
    ? path.join(resourcesRoot(), 'native-python', 'win-x64', 'python.exe')
    : path.join(resourcesRoot(), 'native-python', `darwin-${process.arch}`, 'bin', 'python3')
};
