param([string]$OutputDirectory = (Join-Path (Split-Path -Parent (Split-Path -Parent $PSScriptRoot)) 'public\downloads'))
$ErrorActionPreference = 'Stop'
$venv = Join-Path $PSScriptRoot '.venv'
$python = Join-Path $venv 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) { py -3 -m venv $venv }
& $python -m pip install --disable-pip-version-check --quiet -r (Join-Path $PSScriptRoot 'requirements.txt') pyinstaller==6.17.0
if ($LASTEXITCODE -ne 0) { throw 'Unable to install build requirements.' }
& $python -c "from PIL import Image; from rapidocr import RapidOCR; from rapidocr.utils.typings import LangRec,ModelType,OCRVersion; e=RapidOCR(params={'Rec.lang_type':LangRec.KOREAN,'Rec.ocr_version':OCRVersion.PPOCRV4,'Rec.model_type':ModelType.MOBILE}); e(Image.new('RGB',(64,32),'white'),use_det=False,use_cls=False,use_rec=True)"
if ($LASTEXITCODE -ne 0) { throw 'Unable to prepare the Korean OCR model.' }
& $python -m PyInstaller --noconfirm --clean (Join-Path $PSScriptRoot 'KVI-DarkWar-Sync.spec')
if ($LASTEXITCODE -ne 0) { throw 'Unable to package KVI Dark War OCR Sync.' }
$built = Join-Path (Get-Location) 'dist\KVI-DarkWar-Sync.exe'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
Copy-Item -LiteralPath $built -Destination (Join-Path $OutputDirectory 'KVI-DarkWar-Sync.exe') -Force
$staging = Join-Path ([System.IO.Path]::GetTempPath()) ('kvi-ocr-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $staging | Out-Null
try {
  Copy-Item -LiteralPath $built -Destination (Join-Path $staging 'KVI-DarkWar-Sync.exe')
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination (Join-Path $staging 'README.md')
  Compress-Archive -Path (Join-Path $staging '*') -DestinationPath (Join-Path $OutputDirectory 'kvi-darkwar-sync.zip') -Force
} finally {
  Remove-Item -LiteralPath $staging -Recurse -Force
}
Write-Host "Built $built"
