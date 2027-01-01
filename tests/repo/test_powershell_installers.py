"""Check the PowerShell Install-Python and Install-Node commands."""

import unittest

import _loader

UTILS = _loader.SOURCE / "dot_config/powershell/modules/Utils.psm1"


class TestInstallerCommandsPresent(unittest.TestCase):
    def test_python_and_node_commands_exist(self):
        text = UTILS.read_text()
        self.assertIn("function global:Install-Python {", text)
        self.assertIn("function global:Install-Node {", text)
        self.assertIn("function global:Install-WingetPackage {", text)
        self.assertIn("OpenJS.NodeJS.LTS", text)
        self.assertIn("Python.Python.3", text)
        self.assertIn("winget install --id $Id", text)

    def test_python_uses_latest_3x_package(self):
        text = UTILS.read_text()
        self.assertIn("[regex]::Match([string]$line, 'Python\\.Python\\.3\\.(\\d+)')", text)
        self.assertIn("$minor -gt $bestMinor", text)
