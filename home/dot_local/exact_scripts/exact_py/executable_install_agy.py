#!/usr/bin/env python3
"""Install or update the Antigravity CLI (agy) from Google's release manifest.

Google's own bootstrapper (`curl -fsSL https://antigravity.google/cli/install.sh
| bash`) installs the same binary, but it runs `agy install` afterwards, which
rewrites shell profiles; the ones here belong to chezmoi. This fetches the
manifest itself so the payload is checked against its sha512 before it is moved
into place, and leaves PATH alone — ~/.local/bin is already on it.

Termux: Google publishes a bionic build under the `android_arm64` manifest, and
that binary's interpreter is /system/bin/linker64, so it runs natively. No
glibc-runner, no launcher. Google publishes no android x64 build.
"""
import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile

from _shared import Platform, download, fetch_json, log, windows_home

MANIFEST_BASE = "https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests"
# Manifest keys are Go's GOOS_GOARCH, which is what the URL path already uses.
OS_WORDS = {"linux": "linux", "android": "android", "darwin": "darwin", "windows": "windows"}
ARCH_WORDS = {"x64": "amd64", "arm64": "arm64"}
# The tarballs hold a single `antigravity`; the installer names it `agy`.
ARCHIVE_BINARY = "antigravity"
INSTALL_NAME = "agy"


def platform_key(p, musl=False):
    """Manifest key for the platform, or None where Google publishes nothing.

    Only android is arch-limited: it ships arm64 (Termux on a phone) and no x64.
    Musl Linux has its own key because the glibc build will not start there.
    """
    if p.os == "android" and p.arch != "arm64":
        return None
    os_word, arch_word = p.vendor(os=OS_WORDS, arch=ARCH_WORDS)
    key = f"{os_word}_{arch_word}"
    if os_word == "linux" and musl:
        key += "_musl"
    return key


def manifest_url(key):
    return f"{MANIFEST_BASE}/{key}.json"


def is_musl():
    """True on a musl Linux, matching the check Google's bootstrapper makes."""
    if any(os.path.exists(path) for path in
           ("/lib/libc.musl-x86_64.so.1", "/lib/libc.musl-aarch64.so.1")):
        return True
    try:
        result = subprocess.run(["ldd", "/bin/ls"], capture_output=True, text=True, timeout=10)
    except Exception:
        return False
    return "musl" in result.stdout + result.stderr


def sha512_of(path):
    digest = hashlib.sha512()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def install_binary(manifest, dest_dir, *, exe_ext="", opener=None):
    """Download, verify, extract and move the binary into dest_dir.

    The payload is either the binary itself (the Windows manifest points at a
    .exe) or a tar.gz holding `antigravity`. Returns the installed path.
    """
    url = manifest["url"]
    expected = manifest["sha512"]
    os.makedirs(dest_dir, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="agy-") as work:
        payload = download(url, os.path.join(work, "payload"), opener=opener)
        actual = sha512_of(payload)
        if actual != expected:
            raise RuntimeError(
                f"checksum mismatch for {url}: expected {expected}, got {actual}"
            )

        binary = payload
        if tarfile.is_tarfile(payload):
            src_dir = os.path.join(work, "src")
            with tarfile.open(payload, "r:*") as t:
                t.extractall(path=src_dir)
            binary = None
            for dirpath, _, filenames in os.walk(src_dir):
                if ARCHIVE_BINARY in filenames:
                    binary = os.path.join(dirpath, ARCHIVE_BINARY)
                    break
            if binary is None:
                raise RuntimeError(f"no '{ARCHIVE_BINARY}' binary in the archive from {url}")

        dest = os.path.join(dest_dir, INSTALL_NAME + exe_ext)
        if os.path.exists(dest):
            os.remove(dest)
        shutil.move(binary, dest)
        if os.name != "nt":
            os.chmod(dest, 0o755)

    return dest


def verify(dest):
    try:
        result = subprocess.run([dest, "--version"], capture_output=True, text=True, timeout=60)
    except Exception as e:
        log(f"Error: installed but could not run {dest}: {e}", "red")
        return 1
    if result.returncode != 0:
        log(f"Error: {dest} --version failed (exit {result.returncode}).", "red")
        return 1
    # Android logs a timezone line to stderr; only stdout holds the version.
    lines = [line for line in result.stdout.strip().splitlines() if line]
    log(f"agy installed -> {dest}" + (f" ({lines[0]})" if lines else ""), "green")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Install or update the Antigravity CLI (agy).")
    parser.add_argument("-d", "--dir", help="install directory (default: ~/.local/bin)")
    args = parser.parse_args(argv)

    p = Platform.detect()
    log(f"Platform: {p.os}/{p.arch}", "cyan")

    key = platform_key(p, musl=is_musl() if p.os == "linux" else False)
    if key is None:
        log(f"Error: no Antigravity CLI build for {p.os}/{p.arch}.", "red")
        return 1

    url = manifest_url(key)
    manifest = fetch_json(url, timeout=30)
    if not manifest:
        log(f"Error: could not fetch the release manifest {url}.", "red")
        return 1
    if not manifest.get("url") or not manifest.get("sha512"):
        log(f"Error: malformed release manifest at {url}.", "red")
        return 1

    dest_dir = args.dir or windows_home(".local", "bin")
    log(f"Installing Antigravity CLI {manifest.get('version', 'unknown')} from: {manifest['url']}", "cyan")
    try:
        dest = install_binary(manifest, dest_dir, exe_ext=p.exe_ext)
    except Exception as e:
        log(f"Error installing agy: {e}", "red")
        return 1

    return verify(dest)


if __name__ == "__main__":
    sys.exit(main())
