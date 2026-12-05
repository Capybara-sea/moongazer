$ErrorActionPreference = 'Stop'
$directory = $env:MOONGAZER_INIT_DIR
if ($directory.Contains(';')) { throw 'The CLI directory contains a semicolon and cannot be added to PATH.' }

$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
try {
    $path = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
    foreach ($entry in $path.Split(';')) {
        $expanded = [Environment]::ExpandEnvironmentVariables($entry.Trim().Trim('"'))
        if ($expanded.TrimEnd('\', '/') -ieq $directory.TrimEnd('\', '/')) {
            Write-Output "Windows user PATH already contains: $directory"
            exit 0
        }
    }
    $kind = if ($key.GetValueNames() -contains 'Path') {
        $key.GetValueKind('Path')
    } else {
        [Microsoft.Win32.RegistryValueKind]::ExpandString
    }
    $updated = if ($path -eq '') { $directory } else { "$($path.TrimEnd(';'));$directory" }
    $key.SetValue('Path', $updated, $kind)
    Write-Output "Added to Windows user PATH: $directory"
} finally {
    $key.Dispose()
}
