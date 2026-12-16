# Verify local release output. Extract into a new, isolated directory for browser QA.
[CmdletBinding()]
param([string]$Label = '')
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$version = (ConvertFrom-Json ([IO.File]::ReadAllText((Join-Path $root 'package.json')))).version
if (!$Label) { $Label = [Guid]::NewGuid().ToString('N').Substring(0, 10) }
if ($Label -notmatch '^[a-zA-Z0-9-]+$') { throw 'Invalid test label.' }
$archive = Join-Path $root "release/Gemini-Ultimate-$version-Edge.zip"
$hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
$stored = ([IO.File]::ReadAllText("$archive.sha256") -split '\s+')[0]
if ($hash -cne $stored) { throw 'Release SHA-256 does not match.' }
$dest = Join-Path $root ".work/accept-$Label"
$dist = Join-Path $root 'dist'
if (Test-Path -LiteralPath $dest) { throw 'Use a new acceptance label.' }
$zip = [IO.Compression.ZipFile]::OpenRead($archive)
try {
    $paths = @($zip.Entries | ForEach-Object { $_.FullName })
    if ($paths.Count -ne ($paths | Sort-Object -Unique).Count) { throw 'Duplicate archive entry.' }
    if ('manifest.json' -notin $paths) { throw 'Missing manifest at archive root.' }
    foreach ($p in $paths) {
        if ($p -cnotmatch '^(?:manifest\.json|(?:settings|popup|preview)\.html|(?:capture|content|panel|popup|preview|settings|worker|locale-en|locale-zh-TW)\.js|icon/(?:16|32|48|128)\.png)$') {
            throw "Unexpected archive entry $p"
        }
    }
} finally { $zip.Dispose() }
Expand-Archive -LiteralPath $archive -DestinationPath $dest
$actual = @(Get-ChildItem -LiteralPath $dist -Recurse -Force -File)
if ($actual.Count -ne $paths.Count -or $paths.Count -ne 17) { throw 'Unexpected release file count.' }
$checks = @()
foreach ($entry in $actual) {
    $relative = [IO.Path]::GetRelativePath($dist, $entry.FullName).Replace('\','/')
    $copy = Join-Path $dest $relative
    if ($relative -cnotin $paths) { throw "Missing entry $relative" }
    $sourceHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $entry.FullName).Hash
    $fileHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $copy).Hash
    if ($sourceHash -cne $fileHash) { throw "Different bytes for $relative" }
    $checks += [ordered]@{ path = $relative; bytes = $entry.Length; sha256 = $fileHash.ToLowerInvariant() }
}
$manifest = ConvertFrom-Json ([IO.File]::ReadAllText((Join-Path $dest 'manifest.json')))
if ($manifest.version -ne $version -or $manifest.manifest_version -ne 3) { throw 'Wrong release version.' }
if (($manifest.permissions -join ',') -cne 'storage' -or $manifest.host_permissions -or $manifest.optional_permissions) { throw 'Unexpected permission.' }
if ($manifest.content_scripts.Count -ne 1 -or (($manifest.content_scripts[0].matches -join ',') -cne 'https://gemini.google.com/*') -or $manifest.content_scripts[0].all_frames) { throw 'Unexpected content script scope.' }
$validated = [ordered]@{
    time = [DateTime]::UtcNow.ToString('o')
    name = [IO.Path]::GetFileName($archive)
    version = $version
    bytes = (Get-Item -LiteralPath $archive).Length
    sha256 = $hash
    rootManifest = $true
    sameFiles = $true
    permissions = $manifest.permissions
    matches = $manifest.content_scripts[0].matches
    entries = $checks
}
$proof = Join-Path $root 'test-results'
[IO.Directory]::CreateDirectory($proof) | Out-Null
[IO.File]::WriteAllText((Join-Path $proof 'package.json'), ($validated | ConvertTo-Json -Depth 6) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
Write-Output "Verified $($checks.Count) entries, $hash"
Write-Output $dest
