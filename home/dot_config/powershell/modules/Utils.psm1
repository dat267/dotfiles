# --- Bash-equivalent utilities (extracted from user profile) ---
# Windows PowerShell 5.1 must be able to parse this file: the profile imports it
# with -ErrorAction SilentlyContinue, so a PS7-only operator (`??`, `? :`) would
# drop every function here without a word.

# ls variants
function global:ll  { Get-ChildItem -Force @args | Format-Table Mode, LastWriteTime, Length, Name -AutoSize }
function global:la  { Get-ChildItem -Force @args }
function global:l   { Get-ChildItem @args }

# head / tail
function global:head {
    param([int]$n = 10, [Parameter(ValueFromPipeline=$true, ValueFromRemainingArguments=$true)] $input)
    $input | Select-Object -First $n
}
function global:tail {
    param([int]$n = 10, [Parameter(ValueFromPipeline=$true, ValueFromRemainingArguments=$true)] $input)
    $input | Select-Object -Last $n
}

# wc
function global:wc {
    param([switch]$l, [switch]$w, [switch]$c, [Parameter(ValueFromPipeline=$true)] [string[]]$InputObject)
    begin { $lines = @() }; process { $lines += $InputObject }
    end {
        $text = $lines -join "`n"; $lineCount = $lines.Count
        $wordCount = ($text -split '\s+' | Where-Object { $_ }).Count; $charCount = $text.Length
        if ($l) { return $lineCount }; if ($w) { return $wordCount }; if ($c) { return $charCount }
        "$lineCount $wordCount $charCount"
    }
}

# cat
function global:cat {
    param([switch]$n, [Parameter(Position = 0, ValueFromRemainingArguments = $true)] [string[]]$Path)
    if ($Path) { foreach ($p in $Path) {
        if ($n) { $i = 1; foreach ($line in [System.IO.File]::ReadLines($p)) { "{0,6}`t{1}" -f $i++, $line } }
        else { Get-Content $p }
    } } else { $input | ForEach-Object { $_ } }
}

# realpath / basename / dirname
function global:realpath { param([string]$Path) $resolved = (Resolve-Path $Path -ErrorAction SilentlyContinue).Path; if ($resolved) { $resolved } else { [System.IO.Path]::GetFullPath($Path) } }
function global:basename { param([string]$Path, [string]$Suffix) $b = [System.IO.Path]::GetFileName($Path); if ($Suffix -and $b.EndsWith($Suffix)) { $b = $b.Substring(0, $b.Length - $Suffix.Length) }; $b }
function global:dirname { param([string]$Path) $resolved = (Resolve-Path $Path -ErrorAction SilentlyContinue).Path; if (-not $resolved) { $resolved = $Path }; [System.IO.Path]::GetDirectoryName($resolved) }

# env / export
function global:env {
    param([string]$Name)
    if ($Name) { [System.Environment]::GetEnvironmentVariable($Name) }
    else { Get-ChildItem Env: | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" } }
}
function global:export { param([string]$Assignment) $k,$v = $Assignment -split '=',2; [System.Environment]::SetEnvironmentVariable($k.Trim(),$v); Set-Item -Path "Env:$($k.Trim())" -Value $v }

# source / man / time
function global:source { param([string]$Path) . $Path }
function global:man { param([string]$Command) Get-Help $Command -Full | Out-Host -Paging }
function global:time {
    param([Parameter(ValueFromRemainingArguments=$true)][string[]]$Cmd)
    $sw = [System.Diagnostics.Stopwatch]::StartNew(); & $Cmd[0] ($Cmd | Select-Object -Skip 1); $sw.Stop()
    Write-Host "`nreal`t$($sw.Elapsed.ToString('m\:ss\.fff'))" -ForegroundColor DarkGray
}

# kill / psg / pkill / pgrep
function global:kill { param([string]$Target, [int]$Signal = 15) if ($Target -match '^\d+$') { Stop-Process -Id ([int]$Target) -Force -ErrorAction SilentlyContinue } else { Stop-Process -Name $Target -Force -ErrorAction SilentlyContinue } }
function global:psg { param([string]$Name) if ($Name) { Get-Process | Where-Object { $_.Name -like "*$Name*" } } else { Get-Process | Sort-Object CPU -Descending | Select-Object -First 20 } }
function global:pkill { param([string]$Name) Get-Process | Where-Object { $_.Name -like "*$Name*" } | Stop-Process -Force }
function global:pgrep { param([string]$Name) Get-Process | Where-Object { $_.Name -like "*$Name*" } | Select-Object Id, Name, CPU, WorkingSet | Format-Table -AutoSize }

# diff / hgrep
function global:diff { param([string]$File1, [string]$File2) if (Get-Command git -ErrorAction SilentlyContinue) { git diff --no-index -- $File1 $File2 } else { Compare-Object (Get-Content $File1) (Get-Content $File2) | ForEach-Object { ("< ", "> ")[$_.SideIndicator -eq '=>'] + $_.InputObject } } }
function global:hgrep { param([string]$Pattern) Get-History | Where-Object { $_.CommandLine -match $Pattern } | Select-Object Id, CommandLine | Format-Table -AutoSize }

# tee
function global:tee { param([string]$Path, [switch]$Append, [Parameter(ValueFromPipeline=$true)][object]$InputObject) process { $InputObject | Out-File -FilePath $Path -Append:$Append -Encoding utf8 -Width 9999; $InputObject } }

# md5 / sha256
function global:md5 { param([string]$Path) Get-FileHash $Path -Algorithm MD5 | Select-Object -Expand Hash }
function global:sha256 { param([string]$Path) Get-FileHash $Path -Algorithm SHA256 | Select-Object -Expand Hash }

# ports
function global:ports {
    if (Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue) { Get-NetTCPConnection -State Listen | Select-Object LocalAddress, LocalPort, OwningProcess | Format-Table -AutoSize }
    else { netstat -an | Select-String 'LISTEN' }
}

# df
function global:df { Get-PSDrive -PSProvider FileSystem | Select-Object Name,@{N='Used(GB)';E={[math]::Round(($_.Used/1GB),2)}},@{N='Free(GB)';E={[math]::Round(($_.Free/1GB),2)}},@{N='Total(GB)';E={[math]::Round((($_.Used+$_.Free)/1GB),2)}} | Format-Table -AutoSize }

# chmod / chown stubs
function global:chmod { Write-Warning "chmod is not supported on Windows. Use 'icacls' or 'Set-Acl' instead." }
function global:chown { Write-Warning "chown is not supported on Windows. Use 'icacls' or 'Set-Acl' instead." }

# ln
function global:ln { param([switch]$s, [string]$Target, [string]$Link) if ($s) { New-Item -ItemType SymbolicLink -Path $Link -Target $Target -Force | Out-Null } else { New-Item -ItemType HardLink -Path $Link -Target $Target -Force | Out-Null } }

# cp, mv, rm
function global:cp { param([switch]$r, [switch]$f, [string]$Source, [string]$Destination) $opts = @{Path=$Source;Destination=$Destination}; if ($r) { $opts['Recurse'] = $true }; if ($f) { $opts['Force'] = $true }; Copy-Item @opts }
function global:mv { param([string]$Source, [string]$Destination, [switch]$f) Move-Item -Path $Source -Destination $Destination -Force:$f }
function global:rm { param([switch]$r, [switch]$f, [Parameter(ValueFromRemainingArguments=$true)][string[]]$Path) foreach ($p in $Path) { Remove-Item -Path $p -Recurse:$r -Force:$f -ErrorAction $(if ($f) {'SilentlyContinue'} else {'Continue'}) } }

# --- Python and Node installers (winget) ---

function global:Update-DotfilesProcessPath {
    $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in ($env:PATH -split ';')) {
        if ($entry) { [void]$seen.Add($entry) }
    }
    foreach ($scope in @('Machine', 'User')) {
        $value = [System.Environment]::GetEnvironmentVariable('Path', $scope)
        if (-not $value) { continue }
        foreach ($entry in ($value -split ';')) {
            if ($entry -and $seen.Add($entry)) {
                if ($env:PATH) { $env:PATH = $env:PATH + ';' + $entry }
                else { $env:PATH = $entry }
            }
        }
    }
}

function global:Get-DotfilesPythonPackageId {
    $output = @()
    try {
        $output = & winget search --source winget --id Python.Python.3 --accept-source-agreements 2>$null
    }
    catch {
        $output = @()
    }
    $best = $null
    $bestMinor = -1
    foreach ($line in $output) {
        $match = [regex]::Match([string]$line, 'Python\.Python\.3\.(\d+)')
        if ($match.Success) {
            $minor = [int]$match.Groups[1].Value
            if ($minor -gt $bestMinor) {
                $bestMinor = $minor
                $best = $match.Value
            }
        }
    }
    return $best
}

function global:Install-WingetPackage {
    param([string]$Id)
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
        Write-Error "winget is not available. Install App Installer from the Microsoft Store first."
        return $false
    }
    & winget install --id $Id --exact --source winget --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
        Write-Error "winget install $Id failed (exit $LASTEXITCODE)."
        return $false
    }
    Update-DotfilesProcessPath
    return $true
}

function global:Install-Python {
    $id = Get-DotfilesPythonPackageId
    if (-not $id) {
        Write-Error "Could not find a Python 3 package in winget."
        return
    }
    if (-not (Install-WingetPackage $id)) { return }

    $patterns = @()
    if ($env:LOCALAPPDATA) { $patterns += "$env:LOCALAPPDATA\Programs\Python\Python3*\python.exe" }
    if ($env:ProgramFiles) { $patterns += "$env:ProgramFiles\Python3*\python.exe" }
    foreach ($pattern in $patterns) {
        foreach ($exe in (Get-ChildItem -Path $pattern -ErrorAction SilentlyContinue)) {
            $dir = Split-Path $exe.FullName -Parent
            if ($env:PATH -notcontains $dir) { $env:PATH = $env:PATH + ';' + $dir }
        }
    }

    $python = Get-Command python -ErrorAction SilentlyContinue
    if ($python) {
        Write-Host "Python installed: $(& python --version 2>&1)"
    }
    else {
        Write-Host "Python installed. Open a new shell if 'python' is not on PATH yet."
    }
}

function global:Install-Node {
    if (-not (Install-WingetPackage 'OpenJS.NodeJS.LTS')) { return }

    if ($env:ProgramFiles) {
        $nodeDir = Join-Path $env:ProgramFiles 'nodejs'
        if ((Test-Path $nodeDir) -and ($env:PATH -notcontains $nodeDir)) {
            $env:PATH = $env:PATH + ';' + $nodeDir
        }
    }

    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node) {
        Write-Host "Node installed: $(& node --version)"
    }
    else {
        Write-Host "Node installed. Open a new shell if 'node' is not on PATH yet."
    }
}
