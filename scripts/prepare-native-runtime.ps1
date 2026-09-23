$ErrorActionPreference = "Stop"
$PythonVersion = "3.12.10"
$ExpectedSha256 = "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3"
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Target = Join-Path $ProjectRoot "resources\native-python\win-x64"
$Archive = Join-Path $env:TEMP "python-$PythonVersion-embed-amd64.zip"
$PythonUrl = "https://www.python.org/ftp/python/$PythonVersion/python-$PythonVersion-embed-amd64.zip"
$ExistingPython = Join-Path $Target "python.exe"
$ExistingPth = Join-Path $Target "python312._pth"

if ((Test-Path -LiteralPath $ExistingPython) -and (Test-Path -LiteralPath $ExistingPth)) {
    $ExistingVersion = (& $ExistingPython --version 2>&1 | Out-String).Trim()
    $ExistingPaths = Get-Content -LiteralPath $ExistingPth
    if ($ExistingVersion -eq "Python $PythonVersion" -and
        $ExistingPaths -contains '..\..\coding-tools-mcp\python_vendor' -and
        $ExistingPaths -contains '..\..\coding-tools-mcp') {
        Write-Host "Portable runtime already ready: $Target" -ForegroundColor Green
        exit 0
    }
}

Write-Host "Preparing portable Python $PythonVersion..." -ForegroundColor Cyan
Invoke-WebRequest -UseBasicParsing -Uri $PythonUrl -OutFile $Archive
$ActualSha256 = (Get-FileHash -LiteralPath $Archive -Algorithm SHA256).Hash.ToLowerInvariant()
if ($ActualSha256 -ne $ExpectedSha256) {
    Remove-Item -LiteralPath $Archive -Force -ErrorAction SilentlyContinue
    throw "Portable Python checksum mismatch: $ActualSha256"
}

if (Test-Path -LiteralPath $Target) {
    Remove-Item -LiteralPath $Target -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $Target | Out-Null

Expand-Archive -LiteralPath $Archive -DestinationPath $Target -Force

$PthFile = Get-ChildItem -LiteralPath $Target -Filter "python*._pth" | Select-Object -First 1
if (-not $PthFile) { throw "Embedded Python ._pth file was not found." }
$Pth = Get-Content -LiteralPath $PthFile.FullName
$Pth = $Pth -replace '^#import site$', 'import site'
if ($Pth -notcontains '..\..\coding-tools-mcp\python_vendor') { $Pth += '..\..\coding-tools-mcp\python_vendor' }
if ($Pth -notcontains '..\..\coding-tools-mcp') { $Pth += '..\..\coding-tools-mcp' }
Set-Content -LiteralPath $PthFile.FullName -Value $Pth -Encoding Ascii

Remove-Item -LiteralPath $Archive -Force -ErrorAction SilentlyContinue
Write-Host "Portable runtime ready: $Target" -ForegroundColor Green
