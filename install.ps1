# 숏폼 스튜디오 설치 (Windows 10/11) — 설치.bat 을 더블클릭하면 이 파일이 실행돼요.
# 이미 설치한 PC에서 다시 돌려도 괜찮아요 (있는 건 건너뜀).
$ErrorActionPreference = "Stop"
$Repo = Split-Path -Parent $MyInvocation.MyCommand.Path
function Step($t) { Write-Host ""; Write-Host "=== $t ===" -ForegroundColor Cyan }
function Ok($t) { Write-Host "  ✓ $t" -ForegroundColor Green }
function Warn($t) { Write-Host "  ⚠ $t" -ForegroundColor Yellow }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User") }

Write-Host "숏폼 스튜디오 설치를 시작해요. (처음엔 10~20분 걸릴 수 있어요)" -ForegroundColor Cyan

# 1. 필요한 프로그램
Step "1/7 필요한 프로그램 확인 (Node.js · Python · ffmpeg · Git)"
$tools = @(
  @{ cmd = "node"; id = "OpenJS.NodeJS.LTS"; name = "Node.js" },
  @{ cmd = "python"; id = "Python.Python.3.12"; name = "Python 3.12" },
  @{ cmd = "ffmpeg"; id = "Gyan.FFmpeg"; name = "ffmpeg" },
  @{ cmd = "git"; id = "Git.Git"; name = "Git" }
)
foreach ($t in $tools) {
  if (Get-Command $t.cmd -ErrorAction SilentlyContinue) { Ok "$($t.name) 있음"; continue }
  Warn "$($t.name) 이(가) 없어서 설치해요 (winget). 설치 창이 뜨면 허락해 주세요."
  winget install -e --id $t.id --accept-source-agreements --accept-package-agreements
  RefreshPath
  if (-not (Get-Command $t.cmd -ErrorAction SilentlyContinue)) { throw "$($t.name) 설치 후에도 찾을 수 없어요. 이 창을 닫고 설치.bat 을 다시 실행해 주세요." }
}

# 2. 파이썬 패키지
Step "2/7 파이썬 패키지 (받아쓰기 whisper · 무료 목소리 edge-tts 등)"
python -m pip install --disable-pip-version-check -q openai-whisper edge-tts pillow numpy requests
Ok "파이썬 패키지 설치됨"

# 3. 렌더 엔진
Step "3/7 렌더 엔진 (Remotion) 패키지"
Push-Location (Join-Path $Repo "engine")
npm ci --no-audit --no-fund
Pop-Location
Ok "엔진 준비됨"

# 4. 데이터 폴더 + 설정 파일
Step "4/7 데이터 폴더 (내 프로젝트·소리·보관함이 저장될 곳)"
$cfgPath = Join-Path $HOME ".shortform-studio.json"
$studio = $null
if (Test-Path $cfgPath) {
  try { $studio = (Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json).studio } catch {}
}
if (-not $studio) {
  $default = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "숏폼스튜디오"
  $ans = Read-Host "  데이터 폴더 위치 (그냥 Enter = $default)"
  $studio = if ($ans) { $ans } else { $default }
}
foreach ($d in @("프로젝트", "캐릭터보관함", "브랜드", "소리\synth", "보관함", "스킬", "휴지통")) {
  New-Item -ItemType Directory -Force (Join-Path $studio $d) | Out-Null
}
Get-ChildItem (Join-Path $Repo "defaults\브랜드") -Filter *.json | ForEach-Object {
  $dst = Join-Path (Join-Path $studio "브랜드") $_.Name
  if (-not (Test-Path $dst)) { Copy-Item $_.FullName $dst }
}
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe") |
  Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
$cfg = [ordered]@{
  studio = ($studio -replace '\\', '/')
  engine = ((Join-Path $Repo "engine") -replace '\\', '/')
  chrome = if ($chrome) { $chrome -replace '\\', '/' } else { "" }
}
[IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
Ok "데이터 폴더: $studio"
Ok "설정 파일: $cfgPath"
if (-not $chrome) { Warn "크롬이 없어요. 렌더할 때 Remotion 이 자기 브라우저를 내려받아 써요 (처음 한 번)." }

# 5. 효과음·배경음악 (코드로 합성 — 저작권 걱정 없음)
Step "5/7 효과음 · 배경음악 만들기"
$talk = Join-Path $Repo "skill\scripts\talk"
if (-not (Get-ChildItem (Join-Path $studio "소리\synth") -Filter *.wav -ErrorAction SilentlyContinue)) {
  python -X utf8 (Join-Path $talk "make_sfx.py") (Join-Path $studio "소리\synth")
}
if (-not (Get-ChildItem (Join-Path $studio "소리") -Filter "bgm_*" -ErrorAction SilentlyContinue)) {
  python -X utf8 (Join-Path $talk "make_bgm.py")
}
Ok "소리 준비됨"

# 6. Claude 스킬 연결 (~/.claude/skills/shortform-studio → 이 저장소의 skill 폴더)
Step "6/7 Claude 스킬 연결"
$skills = Join-Path $HOME ".claude\skills"
New-Item -ItemType Directory -Force $skills | Out-Null
$link = Join-Path $skills "shortform-studio"
$target = Join-Path $Repo "skill"
if (Test-Path $link) {
  $item = Get-Item $link -Force
  if ($item.LinkType -and ($item.Target -contains $target -or "$($item.Target)" -eq $target)) { Ok "이미 연결돼 있어요" }
  else {
    # 백업은 skills 폴더 밖에 (안에 두면 Claude 가 같은 이름 스킬을 두 개로 읽음)
    $bakDir = Join-Path $HOME ".claude\skills-backup"; New-Item -ItemType Directory -Force $bakDir | Out-Null
    $bak = Join-Path $bakDir ("shortform-studio-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
    Move-Item $link $bak
    Warn "예전 스킬 폴더는 $bak 로 옮겨 뒀어요"
    New-Item -ItemType Junction -Path $link -Target $target | Out-Null
    Ok "연결함: $link → $target"
  }
} else {
  New-Item -ItemType Junction -Path $link -Target $target | Out-Null
  Ok "연결함: $link → $target"
}

# 7. 미리보기 파일 + Claude 로그인 확인
Step "7/7 마무리 확인"
if (-not (Test-Path (Join-Path $Repo "skill\scripts\talk\editor\preview.js"))) {
  Push-Location (Join-Path $Repo "engine"); npm run -s preview:build; Pop-Location
}
$claude = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Claude-Data") -Recurse -Filter claude.exe -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $claude) {
  Warn "Claude 데스크톱 앱을 찾지 못했어요. https://claude.ai/download 에서 설치하고 로그인해 주세요."
} else {
  $out = & $claude.FullName -p "OK" --output-format text 2>&1 | Out-String
  if ($out -match "Not logged in|/login") { Warn "앱 안 Claude 로그인이 필요해요 → 로그인.bat 을 더블클릭해서 /login 해 주세요 (각자 자기 Claude 구독으로)." }
  else { Ok "Claude 로그인 확인됨" }
}

Write-Host ""
Write-Host "설치 끝! 실행.bat 을 더블클릭하면 숏폼 스튜디오가 열려요 (http://localhost:5178)." -ForegroundColor Green
