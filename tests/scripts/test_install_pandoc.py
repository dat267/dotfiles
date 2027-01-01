import os
import unittest
from unittest import mock

import _loader

pandoc = _loader.load("install_pandoc")


class TestPandocAssetNaming(unittest.TestCase):
    def test_linux(self):
        self.assertEqual(
            pandoc.asset_name("3.15", "linux", "x64"),
            "pandoc-3.15-linux-amd64.tar.gz",
        )
        self.assertEqual(
            pandoc.asset_name("3.15", "linux", "arm64"),
            "pandoc-3.15-linux-arm64.tar.gz",
        )

    def test_darwin(self):
        self.assertEqual(
            pandoc.asset_name("3.15", "darwin", "x64"),
            "pandoc-3.15-x86_64-macOS.zip",
        )
        self.assertEqual(
            pandoc.asset_name("3.15", "darwin", "arm64"),
            "pandoc-3.15-arm64-macOS.zip",
        )

    def test_windows(self):
        self.assertEqual(
            pandoc.asset_name("3.15", "windows", "x64"),
            "pandoc-3.15-windows-x86_64.zip",
        )
        self.assertEqual(
            pandoc.asset_name("3.15", "windows", "arm64"),
            "pandoc-3.15-windows-x86_64.zip",
        )

    def test_unsupported_is_none(self):
        self.assertIsNone(pandoc.asset_name("3.15", "solaris", "x64"))

    def test_archive_kind(self):
        self.assertEqual(pandoc.archive_kind("linux"), "tar.gz")
        self.assertEqual(pandoc.archive_kind("darwin"), "zip")
        self.assertEqual(pandoc.archive_kind("windows"), "zip")

    def test_binary_name(self):
        self.assertEqual(pandoc.binary_name("linux"), "pandoc")
        self.assertEqual(pandoc.binary_name("darwin"), "pandoc")
        self.assertEqual(pandoc.binary_name("windows"), "pandoc.exe")


class TestPandocInstall(unittest.TestCase):
    def test_spec(self):
        self.assertEqual(pandoc.REPO, "jgm/pandoc")
        self.assertEqual(pandoc.TAG_PREFIX, "")
        self.assertEqual(
            pandoc.INSTALL_DIR,
            os.path.join(os.path.expanduser("~"), ".local", "bin"),
        )

    def test_main_delegates_to_github_helper(self):
        platform = mock.Mock(os="linux", is_android=False)
        with (
            mock.patch.object(pandoc.Platform, "detect", return_value=platform),
            mock.patch.object(pandoc, "install_github_binary", return_value=0) as run,
        ):
            self.assertEqual(pandoc.main(), 0)
        run.assert_called_once_with(
            repo="jgm/pandoc",
            label="pandoc",
            asset_name=pandoc.asset_name,
            binary_name=pandoc.binary_name,
            install_dir=pandoc.INSTALL_DIR,
            tag_prefix="",
            extract="tar.gz",
        )

    def test_android_uses_pacman(self):
        platform = mock.Mock(os="android", is_android=True)
        done = mock.Mock(returncode=0, stdout="pandoc 3.15\n")
        with (
            mock.patch.object(pandoc.Platform, "detect", return_value=platform),
            mock.patch.object(pandoc.subprocess, "run", side_effect=[done, done]) as run,
            mock.patch.object(pandoc, "install_github_binary") as github,
        ):
            self.assertEqual(pandoc.main(), 0)
        github.assert_not_called()
        self.assertEqual(
            run.call_args_list[0].args[0],
            ["pacman", "-S", "--noconfirm", "--needed", "pandoc"],
        )

    def test_android_pacman_failure(self):
        platform = mock.Mock(os="android", is_android=True)
        failed = mock.Mock(returncode=1)
        with (
            mock.patch.object(pandoc.Platform, "detect", return_value=platform),
            mock.patch.object(pandoc.subprocess, "run", return_value=failed),
        ):
            self.assertEqual(pandoc.main(), 1)
