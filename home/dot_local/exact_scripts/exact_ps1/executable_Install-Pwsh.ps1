<#
.SYNOPSIS
    Installs PowerShell 7 into the user profile without administrator rights.
.DESCRIPTION
    Downloads the latest PowerShell 7 ZIP release for the current architecture,
    extracts it to $HOME\Apps\pwsh, and adds that directory to the user PATH.
    Run this from Windows PowerShell 5.1 after deploying the dotfiles.
#>

function Get-PwshAsset {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory = $true)]$Release,
        [Parameter(Mandatory = $true)][string]$Arch
    )

    $asset = $Release.assets |
        Where-Object { $_.name -like "PowerShell-*-win-$Arch.zip" } |
        Select-Object -First 1
    if (-not $asset) {
        throw "No PowerShell release asset found for win-$Arch."
    }
    return $asset
}

function Install-Pwsh {
    [CmdletBinding()]
    param(
        [string]$InstallDir = (Join-Path $HOME 'Apps\pwsh'),
        [string]$Arch = $(if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' })
    )

    $ErrorActionPreference = 'Stop'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

    $release = Invoke-RestMethod 'https://api.github.com/repos/PowerShell/PowerShell/releases/latest'
    $asset = Get-PwshAsset -Release $release -Arch $Arch
    $zip = Join-Path ([System.IO.Path]::GetTempPath()) $asset.name

    try {
        Invoke-WebRequest -UseBasicParsing $asset.browser_download_url -OutFile $zip
        if (Test-Path -LiteralPath $InstallDir) {
            Remove-Item -LiteralPath $InstallDir -Recurse -Force
        }
        New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
        Expand-Archive -LiteralPath $zip -DestinationPath $InstallDir -Force
    }
    finally {
        if (Test-Path -LiteralPath $zip) {
            Remove-Item -LiteralPath $zip -Force
        }
    }

    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $entries = @()
    if ($userPath) {
        $entries = @($userPath -split ';' | Where-Object { $_ })
    }
    if ($entries -notcontains $InstallDir) {
        $entries += $InstallDir
        [Environment]::SetEnvironmentVariable('Path', ($entries -join ';'), 'User')
    }
    $env:Path = "$InstallDir;$env:Path"

    Write-Host "PowerShell installed to $InstallDir. Open a new terminal and run 'pwsh -v'."
}

if ($MyInvocation.InvocationName -ne '.') {
    Install-Pwsh
}
