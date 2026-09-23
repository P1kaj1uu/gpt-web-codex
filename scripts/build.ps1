param([switch]$SkipPortableRuntime)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Push-Location $ProjectRoot
try {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed." }
    if ($SkipPortableRuntime) {
        & npm.cmd run icon:build
        if ($LASTEXITCODE -ne 0) { throw "Icon build failed." }
        & npm.cmd test
        if ($LASTEXITCODE -ne 0) { throw "Tests failed." }
        & npx.cmd electron-builder --win nsis --x64
    }
    else {
        & npm.cmd run dist:win
    }
    if ($LASTEXITCODE -ne 0) { throw "Installer build failed." }
}
finally {
    Pop-Location
}
