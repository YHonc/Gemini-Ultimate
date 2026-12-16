# Rebuild from a separate source checkout. All npm files go into a fresh folder.
[CmdletBinding()]
param([switch]$FromSourceArchive)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$version = (ConvertFrom-Json ([IO.File]::ReadAllText((Join-Path $root 'package.json')))).version
$label = [Guid]::NewGuid().ToString('N').Substring(0,10)
$copy = Join-Path $root ".work/rebuild-$label"
if (Test-Path -LiteralPath $copy) { throw 'Rebuild path must be new.' }
$prefix = "Gemini-Ultimate-$version"
$filename = "$prefix-Edge.zip"
$original = Join-Path $root "release/$filename"
$expected = (Get-FileHash -LiteralPath $original -Algorithm SHA256).Hash.ToLowerInvariant()
if ($FromSourceArchive) {
    $archive = Join-Path $root "release/$prefix-Source.zip"
    $sourceHash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    $stored = ([IO.File]::ReadAllText("$archive.sha256") -split '\s+')[0]
    if ($sourceHash -cne $stored) { throw 'Source ZIP checksum mismatch.' }
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        $names = @($zip.Entries | ForEach-Object { $_.FullName })
        if ($names.Count -ne ($names | Sort-Object -Unique).Count) { throw 'Repeated source archive entry.' }
        foreach ($item in $names) {
            if ($item -match '(^/|\\|:|(^|/)\.\.(/|$)|(^|/)(node_modules|test-results|\.work|\.git|release)(/|$))') { throw "Invalid source package member: $item" }
            if ($item -notmatch '^(?:src/|tools/|tests/|docs/|dist/|package(?:-lock)?\.json$|README(?:\.en)?\.md$|\.gitignore$|\.gitattributes$|\.prettierrc\.json$)') { throw "Unknown source package member: $item" }
        }
    } finally { $zip.Dispose() }
    Expand-Archive -LiteralPath $archive -DestinationPath $copy
    foreach ($item in $names) {
        $src = Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $root $item)
        $dst = Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $copy $item)
        if ($src.Hash -cne $dst.Hash) { throw "Mismatched file $item" }
    }
    Write-Output "Verified $($names.Count) source package members."
} else {
    [IO.Directory]::CreateDirectory($copy) | Out-Null
    foreach ($file in @('package.json','package-lock.json','src','tools','tests','.prettierrc.json')) {
        Copy-Item -LiteralPath (Join-Path $root $file) -Destination $copy -Recurse
    }
}
Push-Location -LiteralPath $copy
try {
    # Use only the local npm cache, and never change global npm settings.
    & rtk npm ci --offline --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed. Verify the npm cache.' }
    if ($FromSourceArchive) {
        # Keep the shipped copy for comparison, then build from source into a new dist directory.
        $dist = (Resolve-Path -LiteralPath (Join-Path $copy 'dist')).Path
        if ($dist -cne [IO.Path]::GetFullPath((Join-Path $copy 'dist'))) { throw 'Unexpected build path.' }
        Rename-Item -LiteralPath $dist -NewName 'shipped-dist'
    }
    & rtk npm run pack
    if ($LASTEXITCODE -ne 0) { throw 'Rebuild failed.' }
    $actual = (Get-FileHash -LiteralPath (Join-Path $copy "release/$filename") -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($expected -cne $actual) { throw 'Rebuilt ZIP differs from the distributed release.' }
    & rtk node --test --test-reporter=dot 'tests/unit/*.test.mjs'
    if ($LASTEXITCODE -ne 0) { throw 'Unit tests failed.' }
    if ($FromSourceArchive) {
        & rtk node tools/verify-results.mjs --archived
        if ($LASTEXITCODE -ne 0) { throw 'Archived results do not reproduce.' }
    }
    Write-Output "Rebuild matched SHA-256 $actual"
    $outputDir = Join-Path $root 'test-results'
    [IO.Directory]::CreateDirectory($outputDir) | Out-Null
    $receipt = [ordered]@{
        time = [DateTime]::UtcNow.ToString('o')
        offline = $true
        fromSourceZip = [bool]$FromSourceArchive
        sourceSHA256 = $sourceHash
        packageSHA256 = $actual
        match = $true
        unitTests = $true
    }
    [IO.File]::WriteAllText((Join-Path $outputDir 'rebuild.json'), ($receipt | ConvertTo-Json) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
} finally { Pop-Location }
