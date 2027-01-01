"""Check the user-scoped PowerShell 7 installer script."""

import pathlib
import shutil
import subprocess
import tempfile
import unittest

import _loader

SCRIPT = (_loader.SOURCE / "dot_local/exact_scripts/exact_ps1"
          / "executable_Install-Pwsh.ps1")

HARNESS = """\
. '{script}'
$release = [pscustomobject]@{{ assets = @(
    [pscustomobject]@{{ name = 'PowerShell-7.5.0-win-x64.zip'; browser_download_url = 'https://example.invalid/x64.zip' }}
    [pscustomobject]@{{ name = 'PowerShell-7.5.0-win-arm64.zip'; browser_download_url = 'https://example.invalid/arm64.zip' }}
) }}
$asset = Get-PwshAsset -Release $release -Arch 'arm64'
if ($asset.browser_download_url -ne 'https://example.invalid/arm64.zip') {{ throw 'wrong asset selected' }}
$failed = $false
try {{ Get-PwshAsset -Release ([pscustomobject]@{{ assets = @() }}) -Arch 'x64' | Out-Null }} catch {{ $failed = $true }}
if (-not $failed) {{ throw 'missing asset did not throw' }}
'ok'
"""


@unittest.skipUnless(shutil.which("pwsh"), "requires pwsh")
class InstallPwshScriptTest(unittest.TestCase):
    def test_script_exists_and_is_user_scoped(self):
        text = SCRIPT.read_text()
        self.assertIn("Join-Path $HOME 'Apps\\pwsh'", text)
        self.assertIn("[Environment]::SetEnvironmentVariable('Path'", text)
        self.assertIn("'User'", text)
        self.assertNotIn("RunAs", text)
        self.assertNotIn("Administrator", text)

    def test_asset_selection_works(self):
        with tempfile.TemporaryDirectory() as temp:
            harness = pathlib.Path(temp, "harness.ps1")
            path = str(SCRIPT).replace("'", "''")
            harness.write_text(HARNESS.format(script=path))
            result = subprocess.run(
                [shutil.which("pwsh"), "-NoProfile", "-File", str(harness)],
                capture_output=True, text=True, timeout=60,
            )
        self.assertEqual(result.returncode, 0, result.stderr[-800:])
        self.assertIn("ok", result.stdout)
