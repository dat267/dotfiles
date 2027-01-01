"""Check the PowerShell Install-Python and Install-Node commands."""

import os
import pathlib
import shutil
import stat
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


def write_winget_stub(directory):
    if os.name == "nt":
        path = pathlib.Path(directory, "winget.cmd")
        path.write_text(
            "@echo off\r\n"
            "if \"%1\"==\"search\" (\r\n"
            "  echo Name Id Version Source\r\n"
            "  echo Python 3.15 Python.Python.3.15 3.15.0 winget\r\n"
            "  echo Python 3.9 Python.Python.3.9 3.9.0 winget\r\n"
            "  exit /b 0\r\n"
            ")\r\n"
            "if \"%1\"==\"install\" (\r\n"
            "  echo INSTALL %3\r\n"
            "  exit /b 0\r\n"
            ")\r\n"
            "exit /b 1\r\n"
        )
        return path
    path = pathlib.Path(directory, "winget")
    path.write_text(
        "#!/bin/sh\n"
        "if [ \"$1\" = search ]; then\n"
        "  echo 'Name Id Version Source'\n"
        "  echo 'Python 3.15 Python.Python.3.15 3.15.0 winget'\n"
        "  echo 'Python 3.9 Python.Python.3.9 3.9.0 winget'\n"
        "  exit 0\n"
        "fi\n"
        "if [ \"$1\" = install ]; then\n"
        "  while [ $# -gt 0 ]; do\n"
        "    if [ \"$1\" = --id ]; then shift; echo \"INSTALL $1\"; exit 0; fi\n"
        "    shift\n"
        "  done\n"
        "fi\n"
        "exit 1\n"
    )
    path.chmod(path.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    return path


HARNESS = """\
. '{utils}'
Install-Python
Install-Node
'DONE'
"""


@unittest.skipUnless(shutil.which("pwsh"), "requires pwsh")
class TestInstallerCommandsRun(unittest.TestCase):
    def test_installs_latest_python_and_node_lts(self):
        with tempfile.TemporaryDirectory() as temp:
            write_winget_stub(temp)
            harness = pathlib.Path(temp, "harness.ps1")
            utils = str(UTILS).replace("'", "''")
            harness.write_text(HARNESS.format(utils=utils))
            env = dict(os.environ)
            env["PATH"] = temp + os.pathsep + env.get("PATH", "")
            result = subprocess.run(
                [shutil.which("pwsh"), "-NoProfile", "-File", str(harness)],
                capture_output=True,
                text=True,
                timeout=60,
                env=env,
            )
        self.assertEqual(result.returncode, 0, result.stderr[-800:])
        self.assertIn("INSTALL Python.Python.3.15", result.stdout)
        self.assertIn("INSTALL OpenJS.NodeJS.LTS", result.stdout)
        self.assertIn("DONE", result.stdout)
