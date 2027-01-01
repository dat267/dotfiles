# dot_local/exact_scripts/exact_py/: Python utility scripts

Standard-library Python tools that chezmoi deploys to `~/.local/scripts/py/`, which `dot_profile` puts on `PATH`. Every script carries the `executable_` prefix; the shared modules (`_*.py`) do not.

## Naming

- The deployed name is the filename minus `executable_`. Words are separated by underscores: `install_aws.py`, `yazi_ffmpeg_split.py`, `url_decode_rename.py`.
- Related scripts share a prefix: `install_<tool>.py` installers and `yazi_*.py` Yazi helpers.
- Standalone tools use a bare name: `cloudsh.py`, `dotfiles.py`, `lsp.py`, `sysinfo.py`, and `mpv`, an extensionless drop-in.

## Scripts

### Installers

- `executable_install_*.py`: tool installers. Most download the latest GitHub release into `~/.local/bin/`. `install_pandoc.py` installs the native `pandoc` package with pacman on Termux and the GitHub release archive elsewhere. `install_agy.py` instead reads Google's Antigravity CLI manifest (`https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/<platform>.json`), checks the payload's sha512, and installs `agy`; Termux takes the `android_arm64` build, whose `/system/bin/linker64` interpreter runs natively. It deliberately skips the vendor bootstrapper's trailing `agy install`, which rewrites shell profiles chezmoi manages. `install_pi.py` instead runs the platform's official installer (`https://pi.dev/install.sh` under sh on POSIX, `install.ps1` under PowerShell on Windows), detached from the terminal so its tty-gated prompts take their non-interactive defaults.
- `executable_install_claude.py`, `executable_install_opencode.py`: install or update Claude Code and OpenCode from the native binary in each tool's npm platform package (`@anthropic-ai/claude-code-<platform>`, `@opencode/cli-<platform>`), fetched from the registry and checked against its sha512 integrity; no node or npm is involved. Rerunning one is the update, `--check` only compares versions (exit 1 when an update is available), `--version` pins one, and `--force` reinstalls. On Termux the binary goes to `~/.local/lib/<tool>-native/` and a generated launcher at `~/.local/bin/<tool>` runs it through `grun`, with `claude update` and `opencode upgrade` sent back to the installer. OpenCode starts its server by re-executing `process.execPath`, which under `grun` is the glibc loader, so its launcher runs `opencode serve` on `127.0.0.1:47096` (`OPENCODE_TERMUX_PORT`) with a password in `~/.local/state/opencode-termux/` and appends `--server` to every other command. Patching the binary with `grun --configure` instead makes these Bun builds segfault.
- `executable_install_tools.py`, `executable_uninstall_tools.py`: install or remove the tool binaries published in this repo's own GitHub releases (`dat267/dotfiles`).
- `executable_lsp.py`: installs LSP servers (gopls, pyright, and others).
- `executable_gim.py`: installs private Go binaries over SSH (`gim <repo[@version]>`).

### Pi tooling

- `executable_pi_sandbox.py`, `executable_pier_sandbox.py`: the bubblewrap launchers for pi and pier (aliases `pix` and `piex`). Each is a thin `Profile` declaration over `_sandbox.py`.

### Yazi helpers

- `executable_yazi_*.py`: media and translation helpers bound in Yazi's `keymap.toml`.

### Everyday tools

- `executable_cloudsh.py`: SSH into GCP Cloud Shell. It hands the tunnel and ssh to `gcloud cloud-shell ssh` (whose `--dry-run` stops the tunnel before exiting) and passes keepalives through `--ssh-flag`. It retries interactive sessions that drop with exit 255, but not one-shot commands, which could otherwise run twice. It filters gcloud's tunnel status lines and teardown tracebacks out of stderr.
- `executable_dotfiles.py`: rclone and git sync (`dotfiles up`, `dotfiles down`).
- `executable_ntfy.py`: push notifications through ntfy.sh or a self-hosted server. The body comes from an argument or stdin; the target from `--topic`, `$NTFY_TARGET`, or `~/.config/ntfy/target`.
- `executable_serve.py`: LAN file sharing. Serves a directory or one file and prints URLs and an ASCII QR code, with optional `--token`, `--upload`, `--once`, and `--timeout`, and moves to the next port when one is taken. `--timeout` (default 30 seconds) bounds every read and write on a connection, so a client that stops mid-request cannot pin its thread. The single-file guard compares decoded paths, so a name with a space or non-ASCII character works. Uploads are capped at 100 MB, refused with 413 before the body is read. The QR code needs `qrencode`; without it only the URLs print.
- `executable_extract.py`: archive extraction. zip and tar use the standard library, and tar symlinks and hardlinks are recreated as links; .7z, .lzma, .lz4 and .rar use `7z` and `unrar`, and a file that is not an archive is refused rather than handed to them. It refuses absolute or `..` member paths (link targets included), and a non-empty destination unless `-f`/`--force` is given. `-C` sets the destination, `-l` lists members without extracting, and `-q` reports only errors.
- `executable_crypt.py`: authenticated file encryption with ChaCha20-Poly1305 and scrypt, in pure Python. The header records which key-derivation function made the key (scrypt, or PBKDF2 where `hashlib.scrypt` is missing), so a file written anywhere reads everywhere; version 1 files, which recorded nothing, still decrypt.
- `executable_dua.py`: a disk usage analyzer in the style of dua. It shows totals or the largest files, scans with one forked worker per core (`-t` sets the count), and counts hardlinks once unless given `-l`.
- `executable_mdk.py`: one-shot markdown search. ripgrep lists matching lines, fzf picks one, and `$EDITOR` opens at the match (alias `mdk`).
- `executable_ports.py`: listening sockets from `ss -tlnp`, classified as exposed, bound, or local. Scope-qualified IPv6 listeners (`[addr]%iface:port`) parse like any other.
- Converters for shell pipelines: `executable_jsonfmt.py` (pretty-print, minify, or sort JSON), `executable_epoch.py` (epoch to and from ISO), `executable_csvtable.py` (CSV to an aligned table), `executable_dupfind.py` (duplicate files by size and hash), `executable_b64.py` (base64 for binary data).
- `executable_sysinfo.py`, `executable_url_decode_rename.py`, `executable_mpv`.

### Shared modules

- `_shared.py`: platform detection, colored logging, and download helpers, including `install_github_binary` for the single-binary release installers. `windows_home()` is where every installer destination comes from: it prefers `USERPROFILE`, so an MSYS2 or Cygwin Python writes to the Windows profile instead of its emulated home.
- `_npm_native.py`: the npm-registry install, integrity check, atomic binary swap, and Termux launcher behind `install_claude.py` and `install_opencode.py`. Each script declares a `Tool` (package, os words, launcher template) and delegates here.
- `_pi_install.py`: resolves the pi package and launcher, for both managed releases and legacy npm installs. The repo's `tools/pi_lint_extensions.py` imports it too.
- `_sandbox.py`: the bubblewrap launcher behind `pi_sandbox.py` and `pier_sandbox.py`. Each of those declares a `Profile` (tool, env prefix, unsandboxed subcommands, agent-state variables, host service sockets) and delegates here, so the writable allowlist, argv assembly, probe, and fallbacks exist once. It replaces `$XDG_RUNTIME_DIR` with a private tmpfs, binds back only the profile's socket, the ssh agent, and `$WAYLAND_DISPLAY` (a name joined to the runtime dir, which is how `wl-clipboard` reaches the clipboard), and, after the writable binds, masks the host IPC endpoints outside it (system bus, X11/ICE/XIM, tmux, journald), since each is a way to act on the host. It also unshares the PID and SysV IPC namespaces. A workspace inside a tree the plan replaces with a tmpfs (the runtime dir, a masked IPC directory, ssh's drop-in dir) has no directory left for `--chdir`, so the launch is refused with exit 2 and a message naming the mount, rather than failing inside bwrap. X11's abstract socket is the one endpoint it cannot mask.

## Conventions

- Shebang: `#!/usr/bin/env python3`.
- Standard library only.
- Data goes to stdout. Pipeline tools print messages to stderr with `eprint()`; installers report progress with `_shared.log()`.
- Yazi scripts end with `input("Press Enter to continue...")` so their output stays visible.
- Yazi wraps paths in single quotes; strip them with `if len(p) >= 2 and p[0] == p[-1] and p[0] in "'\"": p = p[1:-1]`.
- Installers download the latest release, extract it, place the binary, and verify it with `--version`.

## Tests

- The tests live in the repo's `tests/scripts/`, outside the deployed tree: stdlib `unittest` modules, one per script. Run `python3 -m unittest discover -s tests` from the repo root.
- `tests/_loader.py` imports scripts by path, handling the `executable_` prefix, hyphenated or underscored stems, and the extensionless `mpv`.
- Network and install side effects are mocked. Tests cover pure logic and the commands `main()` builds.

## Don't

- Add pip dependencies.
- Remove the `executable_` prefix; chezmoi strips it on deploy.
- Hardcode versions; installers detect the latest release.
