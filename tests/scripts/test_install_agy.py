"""install_agy.py: Google's Antigravity CLI from its release manifest.

Termux matters here: Google publishes a separate bionic android build, and the
manifest key is `android_arm64`, not the `linux_arm64` a Termux python would
derive from platform.system(). The binary links /system/bin/linker64, so no
glibc-runner and no launcher are involved.
"""
import hashlib
import io
import os
import shutil
import tarfile
import unittest
from unittest import mock

import _loader

# Distinguishes "no manifest given" from "the manifest fetch failed (None)".
UNSET = object()

agy = _loader.load("install_agy")
shared = _loader.load("_shared")


def sha512_of_bytes(payload):
    return hashlib.sha512(payload).hexdigest()


def read_bytes(path):
    with open(path, "rb") as f:
        return f.read()


def tarball(path, members):
    """Write a .tar.gz holding {archive path: bytes}."""
    with tarfile.open(path, "w:gz") as t:
        for name, payload in members.items():
            info = tarfile.TarInfo(name)
            info.size = len(payload)
            info.mode = 0o755
            t.addfile(info, io.BytesIO(payload))


class TestPlatformKey(unittest.TestCase):
    def key(self, os_name, arch, musl=False):
        return agy.platform_key(shared.Platform(os_name, arch), musl=musl)

    def test_termux_uses_the_android_manifest(self):
        self.assertEqual(self.key("android", "arm64"), "android_arm64")

    def test_linux_arm64(self):
        self.assertEqual(self.key("linux", "arm64"), "linux_arm64")

    def test_linux_musl_has_its_own_build(self):
        self.assertEqual(self.key("linux", "x64", musl=True), "linux_amd64_musl")

    def test_android_ignores_musl(self):
        # Termux is bionic, and the android build is the one that runs there.
        self.assertEqual(self.key("android", "arm64", musl=True), "android_arm64")

    def test_darwin_and_windows(self):
        self.assertEqual(self.key("darwin", "arm64"), "darwin_arm64")
        self.assertEqual(self.key("windows", "x64"), "windows_amd64")


class TestManifestUrl(unittest.TestCase):
    def test_url_names_the_platform(self):
        self.assertEqual(
            agy.manifest_url("android_arm64"),
            f"{agy.MANIFEST_BASE}/android_arm64.json",
        )


class FakeDownload:
    """Stand-in for _shared.download: writes a payload to the dest path."""

    def __init__(self, payload):
        self.payload = payload
        self.calls = []

    def __call__(self, url, dest, **kwargs):
        self.calls.append((url, dest))
        with open(dest, "wb") as f:
            f.write(self.payload)
        return dest


class TestInstallBinary(unittest.TestCase):
    def setUp(self):
        self.tmp = _loader.tempdir()
        self.dest_dir = os.path.join(self.tmp, "bin")
        self.payload_path = os.path.join(self.tmp, "payload")

    def test_archive_installs_the_antigravity_binary_as_agy(self):
        payload = b"#!/bin/sh\necho 1.5.24\n"
        tarball(self.payload_path, {"package/antigravity": payload})
        manifest = {
            "version": "1.5.24",
            "url": "https://example.invalid/cli_android_arm64.tar.gz",
            "sha512": sha512_of_bytes(read_bytes(self.payload_path)),
        }

        with mock.patch.object(agy, "download", FakeDownload(read_bytes(self.payload_path))):
            dest = agy.install_binary(manifest, self.dest_dir)

        self.assertEqual(dest, os.path.join(self.dest_dir, "agy"))
        with open(dest, "rb") as f:
            self.assertEqual(f.read(), payload)
        self.assertTrue(os.access(dest, os.X_OK))

    def test_plain_binary_payload_is_installed_directly(self):
        payload = b"MZ fake windows binary"
        manifest = {
            "version": "1.5.24",
            "url": "https://example.invalid/cli_windows_x64.exe",
            "sha512": sha512_of_bytes(payload),
        }

        with mock.patch.object(agy, "download", FakeDownload(payload)):
            dest = agy.install_binary(manifest, self.dest_dir, exe_ext=".exe")

        self.assertEqual(dest, os.path.join(self.dest_dir, "agy.exe"))
        with open(dest, "rb") as f:
            self.assertEqual(f.read(), payload)

    def test_checksum_mismatch_leaves_no_binary(self):
        payload = b"#!/bin/sh\necho tampered\n"
        tarball(self.payload_path, {"package/antigravity": payload})
        manifest = {
            "version": "1.5.24",
            "url": "https://example.invalid/cli_android_arm64.tar.gz",
            "sha512": "0" * 128,
        }

        with mock.patch.object(agy, "download", FakeDownload(read_bytes(self.payload_path))):
            with self.assertRaises(RuntimeError) as caught:
                agy.install_binary(manifest, self.dest_dir)

        self.assertIn("checksum", str(caught.exception))
        self.assertFalse(os.path.exists(os.path.join(self.dest_dir, "agy")))

    def test_archive_without_the_binary_is_an_error(self):
        tarball(self.payload_path, {"package/README": b"nope"})
        raw = read_bytes(self.payload_path)
        manifest = {
            "version": "1.5.24",
            "url": "https://example.invalid/cli_android_arm64.tar.gz",
            "sha512": sha512_of_bytes(raw),
        }

        with mock.patch.object(agy, "download", FakeDownload(raw)):
            with self.assertRaises(RuntimeError) as caught:
                agy.install_binary(manifest, self.dest_dir)

        self.assertIn("antigravity", str(caught.exception))


class TestMain(unittest.TestCase):
    def setUp(self):
        self.tmp = _loader.tempdir()
        self.dest_dir = os.path.join(self.tmp, "bin")
        self.payload = b"#!/bin/sh\necho 1.5.24\n"
        self.payload_path = os.path.join(self.tmp, "payload")
        tarball(self.payload_path, {"package/antigravity": self.payload})
        self.manifest = {
            "version": "1.5.24",
            "url": "https://example.invalid/cli_android_arm64.tar.gz",
            "sha512": sha512_of_bytes(read_bytes(self.payload_path)),
        }

    def run_main(self, platform=None, manifest=UNSET, argv=None, run=None):
        platform = platform or shared.Platform("android", "arm64")
        manifest = self.manifest if manifest is UNSET else manifest
        argv = argv or ["--dir", self.dest_dir]
        completed = run or mock.Mock(returncode=0, stdout="1.5.24\n", stderr="")
        with mock.patch.object(agy.Platform, "detect", return_value=platform), \
             mock.patch.object(agy, "fetch_json", return_value=manifest), \
             mock.patch.object(agy, "download", FakeDownload(read_bytes(self.payload_path))), \
             mock.patch.object(agy.subprocess, "run", return_value=completed):
            return agy.main(argv)

    def test_installs_and_reports_the_version(self):
        self.assertEqual(self.run_main(), 0)
        self.assertTrue(os.path.exists(os.path.join(self.dest_dir, "agy")))

    def test_unreachable_manifest_fails(self):
        self.assertEqual(self.run_main(manifest=None), 1)

    def test_manifest_without_url_or_checksum_fails(self):
        self.assertEqual(self.run_main(manifest={"version": "1.5.24"}), 1)

    def test_missing_android_x64_manifest_fails(self):
        self.assertEqual(self.run_main(platform=shared.Platform("android", "x64")), 1)

    def test_musl_suffix_is_used_for_linux(self):
        seen = []

        def record(url, **kwargs):
            seen.append(url)
            return self.manifest

        with mock.patch.object(agy, "is_musl", return_value=True), \
             mock.patch.object(agy, "fetch_json", side_effect=record), \
             mock.patch.object(agy, "download", FakeDownload(read_bytes(self.payload_path))), \
             mock.patch.object(agy.subprocess, "run", return_value=mock.Mock(returncode=0, stdout="1.5.24\n", stderr="")), \
             mock.patch.object(agy.Platform, "detect", return_value=shared.Platform("linux", "x64")):
            self.assertEqual(agy.main(["--dir", os.path.join(self.tmp, "m")]), 0)
        self.assertTrue(seen and seen[0].endswith("/linux_amd64_musl.json"), seen)

    def test_version_check_failure_propagates(self):
        failed = mock.Mock(returncode=1, stdout="", stderr="boom")
        self.assertEqual(self.run_main(run=failed), 1)


if __name__ == "__main__":
    unittest.main()
