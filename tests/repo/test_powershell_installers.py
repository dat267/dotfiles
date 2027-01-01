"""Check the PowerShell Install-Python and Install-Node commands."""

import pathlib
import shutil
import subprocess
import tempfile
import unittest

import _loader

UTILS = _loader.SOURCE / "dot_config/powershell/modules/Utils.psm1"


class TestInstallerCommandsPresent(unittest.TestCase):
    def test_python_and_node_commands_exist(self):
        text = UTILS.read_text()
        self.assertIn("function global:Install-Python {", text)
        self.assertIn("function global:Install-Node {", text)
        self.assertIn("OpenJS.NodeJS.LTS", text)
        self.assertIn("Python.Python.3", text)


HARNESS = """\
$global:installed = @()

function global:winget {
    $all = @($args)
    if ($all.Count -gt 0 -and $all[0] -eq 'search') {
        Write-Output 'Name Id Version Source'
        Write-Output 'Python 3.15 Python.Python.3.15 3.15.0 winget'
        Write-Output 'Python 3.9 Python.Python.3.9 3.9.0 winget'
        $global:LASTEXITCODE = 0
        return
    }
    if ($all.Count -gt 0 -and $all[0] -eq 'install') {
        for ($i = 0; $i -lt $all.Count - 1; $i++) {
            if ($all[$i] -eq '--id') { $global:installed += $all[$i + 1] }
        }
        $global:LASTEXITCODE = 0
        return
    }
    $global:LASTEXITCODE = 1
}

function global:python { 'Python 3.15.0' }
function global:node { 'v24.0.0' }

. '__UTILS__'
Install-Python
Install-Node
foreach ($id in $global:installed) { Write-Output ("INSTALL " + $id) }
'DONE'
"""


@unittest.skipUnless(shutil.which("pwsh"), "requires pwsh")
class TestInstallerCommandsRun(unittest.TestCase):
    def test_installs_latest_python_and_node_lts(self):
        with tempfile.TemporaryDirectory() as temp:
            harness = pathlib.Path(temp, "harness.ps1")
            utils = str(UTILS).replace("'", "''")
            harness.write_text(HARNESS.replace("__UTILS__", utils), newline="\n")
            result = subprocess.run(
                [shutil.which("pwsh"), "-NoProfile", "-File", str(harness)],
                capture_output=True,
                text=True,
                timeout=60,
            )
        self.assertEqual(result.returncode, 0, result.stderr[-800:])
        self.assertIn("INSTALL Python.Python.3.15", result.stdout)
        self.assertIn("INSTALL OpenJS.NodeJS.LTS", result.stdout)
        self.assertIn("DONE", result.stdout)
