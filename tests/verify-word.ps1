$ErrorActionPreference = 'Stop'
$folder = Join-Path $PSScriptRoot '..\test-results\exports'
$inputFile = (Resolve-Path -LiteralPath (Join-Path $folder 'sample-docx.docx')).Path
$word = $null
$doc = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $doc = $word.Documents.Open($inputFile, $false, $true, $false)
  $body = $doc.Content.Text
  $details = [ordered]@{
    wordVersion = $word.Version
    readOnly = $doc.ReadOnly
    characters = $body.Length
    pages = $doc.ComputeStatistics(2)
    paragraphs = $doc.Paragraphs.Count
    formulas = $doc.OMaths.Count
    tables = $doc.Tables.Count
    pictures = $doc.InlineShapes.Count
    links = $doc.Hyperlinks.Count
    hasChinese = $body.Contains('提取关键问题')
    lastMessage = $body.Contains('回看和整理')
    code = $body.Contains('console.log')
  }
  $json = $details | ConvertTo-Json
  [IO.File]::WriteAllText((Join-Path $folder '..\word-verification.json'),$json,[Text.UTF8Encoding]::new($false))
  Write-Output $json
  if (-not $details.readOnly -or $details.formulas -lt 2 -or $details.tables -lt 1 -or $details.pictures -lt 1 -or -not $details.lastMessage -or -not $details.hasChinese -or -not $details.code) { throw 'DOCX failed roundtrip checks' }
}
finally {
  if ($null -ne $doc) { $doc.Close(0); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($doc) }
  if ($null -ne $word) { $word.Quit(0); [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($word) }
}
