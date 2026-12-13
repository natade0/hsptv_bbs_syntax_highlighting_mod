param([Parameter(Mandatory)][ValidateSet('chrome', 'firefox')] [string] $Browser)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression

$extension = Split-Path $PSScriptRoot -Parent
$root = Split-Path $extension -Parent
$manifest = Get-Content (Join-Path $extension 'manifest.json') -Encoding UTF8 -Raw | ConvertFrom-Json
$suffix = 'zip'
if ($Browser -eq 'firefox') {
    $manifest | Add-Member browser_specific_settings @{
        gecko = @{
            id = 'hsptvbbs_syntax_highlighting@natade.net'
            data_collection_permissions = @{ required = @('none') }
        }
    }
    $suffix = 'xpi'
}

$dist = [IO.Directory]::CreateDirectory((Join-Path $extension 'dist')).FullName
$output = Join-Path $dist "hsptv-bbs-$Browser.$suffix"
$temporary = Join-Path $dist ([IO.Path]::GetRandomFileName())
try {
    $zip = [IO.Compression.ZipFile]::Open($temporary, 'Create')
    try {
        $writer = [IO.StreamWriter]::new($zip.CreateEntry('manifest.json').Open())
        try { $writer.Write(($manifest | ConvertTo-Json -Depth 10)) } finally { $writer.Dispose() }

        $entries = @('content.js', 'mod.js', 'mod.css') + @($manifest.icons.psobject.Properties.Value)
        foreach ($entry in $entries) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $extension $entry), $entry)
        }
        foreach ($entry in 'src/highlight.js', 'src/highlight.css', 'src/tokenize.js', 'LICENSE') {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $root $entry), $entry)
        }
    } finally { $zip.Dispose() }
    Move-Item -LiteralPath $temporary -Destination $output -Force
    Write-Output $output
} finally {
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary }
}
