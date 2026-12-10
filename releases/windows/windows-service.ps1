param([Parameter(Mandatory)][ValidateSet('install','remove')][string]$Action)
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Open WeKan as Administrator from Program Files to register or remove its startup service.'
}

# The Service Control Manager starts the WinSW executable from this directory.
# Require an administrator-protected installation before registering it.
$install = [IO.Path]::GetFullPath($PSScriptRoot)
$programFiles = [IO.Path]::GetFullPath($env:ProgramFiles).TrimEnd('\') + '\'
if (-not $install.StartsWith($programFiles, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Install WeKan in a subdirectory of Program Files before enabling its Windows service.'
}
for ($directory = Get-Item -LiteralPath $install; $directory; $directory = $directory.Parent) {
    if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'A service installation cannot use a redirected folder.' }
    if ($directory.FullName.TrimEnd('\') -eq $programFiles.TrimEnd('\')) { break }
}
$settings = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
$wrapper = Join-Path $install 'WinSW.exe'
$id = 'WeKanStandalone'
$current = Get-CimInstance Win32_Service -Filter "Name='$id'"
if ($current -and -not $current.PathName.Trim('"').Equals($wrapper,[StringComparison]::OrdinalIgnoreCase)) {
    throw 'Remove the WeKan service from the previous installation before reconfiguring it here.'
}
function Invoke-WinSW([string]$Command) {
    & $wrapper $Command | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "WinSW could not ${Command} the WeKan service." }
}

if ($current) {
    if ($current.State -ne 'Stopped') { Invoke-WinSW 'stop' }
    Invoke-WinSW 'uninstall'
}
if ($Action -eq 'remove') {
    Remove-Item -LiteralPath (Join-Path $install 'WinSW.xml') -Force -ErrorAction SilentlyContinue
    Write-Output 'WeKan startup service removed.'
    exit 0
}

$data = Join-Path $env:ProgramData 'WeKan-Standalone'
New-Item -ItemType Directory -Force -Path $data | Out-Null
if ((Get-Item -LiteralPath $data).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The service data directory cannot be redirected.' }
& icacls.exe $data /inheritance:r /grant:r '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' '*S-1-5-19:(OI)(CI)M' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not set the service data permissions.' }
[IO.File]::WriteAllText((Join-Path $data 'settings.json'), ($settings | ConvertTo-Json -Compress), [Text.UTF8Encoding]::new($false))

# Build XML using DOM text nodes. The current directory and data path can
# contain spaces and XML meta-characters.
[xml]$config = @'
<service>
  <id>WeKanStandalone</id><name>WeKan and Caddy</name>
  <description>Run the standalone WeKan server at boot</description>
  <startmode>Automatic</startmode>
  <serviceaccount><domain>NT AUTHORITY</domain><user>LocalService</user></serviceaccount>
  <executable/><arguments/><workingdirectory/><logpath/>
  <log mode="roll"/>
</service>
'@
$config.service.executable = Join-Path $install 'node.exe'
$config.service.arguments = '"' + (Join-Path $install 'run-wekan.cjs') + '"'
$config.service.workingdirectory = $install
$config.service.logpath = $data
foreach ($key in @('WRITABLE_PATH', 'WEKAN_VFS_ARCHIVE', 'WEKAN_VFS_ROOT', 'WEKAN_VFS_OFFSET', 'WEKAN_VFS_LENGTH')) {
    $value = if ($key -eq 'WRITABLE_PATH') { $data } else { [Environment]::GetEnvironmentVariable($key) }
    if ($value) {
        $element = $config.CreateElement('env')
        $element.SetAttribute('name', $key)
        $element.SetAttribute('value', $value)
        [void]$config.service.AppendChild($element)
    }
}
$config.Save((Join-Path $install 'WinSW.xml'))
Invoke-WinSW 'install'
Invoke-WinSW 'start'
Write-Output "WeKan and Caddy are configured to start at boot. Service data: $data"
