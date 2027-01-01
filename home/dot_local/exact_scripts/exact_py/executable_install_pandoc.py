#!/usr/bin/env python3
"""Install pandoc into ~/.local/bin.

Linux, macOS and Windows download the official GitHub release archive.
Termux has no glibc and cannot run the Linux release, so it installs the
native `pandoc` package with pacman instead.
"""
import subprocess

from _shared import Platform, install_github_binary, log, windows_home

REPO = "jgm/pandoc"
INSTALL_DIR = windows_home(".local", "bin")
TAG_PREFIX = ""


def asset_name(tag, os_name, arch):
    """Pandoc release archive for a platform, or None when unsupported."""
    linux = {"x64": "amd64", "arm64": "arm64"}.get(arch)
    if os_name == "linux" and linux:
        return f"pandoc-{tag}-linux-{linux}.tar.gz"
    if os_name == "darwin":
        mac_arch = {"x64": "x86_64", "arm64": "arm64"}.get(arch)
        if mac_arch:
            return f"pandoc-{tag}-{mac_arch}-macOS.zip"
    if os_name == "windows":
        # Pandoc only publishes x86_64 Windows builds; ARM64 Windows runs
        # them under emulation.
        if arch in ("x64", "arm64"):
            return f"pandoc-{tag}-windows-x86_64.zip"
    return None


def archive_kind(os_name):
    return "tar.gz" if os_name == "linux" else "zip"


def binary_name(os_name):
    return "pandoc.exe" if os_name == "windows" else "pandoc"


def install_termux():
    log("Installing pandoc from the Termux repository with pacman...", "cyan")
    try:
        result = subprocess.run(
            ["pacman", "-S", "--noconfirm", "--needed", "pandoc"],
            timeout=600,
        )
    except Exception as e:
        log(f"Error installing pandoc with pacman: {e}", "red")
        return 1
    if result.returncode != 0:
        log(f"Error: pacman exited with status {result.returncode}.", "red")
        return 1
    try:
        version = subprocess.run(
            ["pandoc", "--version"],
            capture_output=True,
            text=True,
            timeout=30,
        )
    except Exception as e:
        log(f"Error: installed but could not run pandoc: {e}", "red")
        return 1
    if version.returncode != 0:
        log(f"Error: pandoc --version failed (exit {version.returncode}).", "red")
        return 1
    log(f"pandoc installed ({version.stdout.strip().splitlines()[0]})", "green")
    return 0


def main():
    platform = Platform.detect()
    if platform.is_android:
        return install_termux()
    return install_github_binary(
        repo=REPO,
        label="pandoc",
        asset_name=asset_name,
        binary_name=binary_name,
        install_dir=INSTALL_DIR,
        tag_prefix=TAG_PREFIX,
        extract=archive_kind(platform.os),
    )


if __name__ == "__main__":
    raise SystemExit(main())
