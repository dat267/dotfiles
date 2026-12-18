# AGENTS.md

Guidelines for AI agents working in this dotfiles repository.

## Chezmoi filename conventions

| Prefix | Effect |
|---|---|
| `dot_` | Deploys as a dotfile (`dot_vimrc` → `~/.vimrc`) |
| `private_` | Mode 0600, or 0700 on a directory. Never remove it from SSH or gitconfig files |
| `executable_` | Sets the executable bit; the prefix is stripped |
| `modify_` | Merges into the existing target at deploy time instead of replacing it |
| `exact_` | The directory's contents are exact: unmanaged files are removed on apply |
| `run_once_`, `run_onchange_` | Lifecycle hooks |
| `*.tmpl` | Go template |

Prefixes stack, as in `private_executable_` or `executable_dot_`.

Edit the chezmoi source, never the deployed target. Keep `{{- ... -}}` whitespace trimming and `{{ if eq .chezmoi.os "..." }}` guards intact. In Yazi's unix rules, never quote `%s` or `%s1`, because Yazi already escapes those paths. The Windows rules quote them on purpose; see `dot_config/yazi/yazi.toml`.

## Layout

The repo root is not the chezmoi source root. `.chezmoiroot` names `home/`, so only what is under `home/` can deploy. Everything else is development material:

```
home/      chezmoi source root: every deployed file, the hooks, and chezmoi's own .chezmoi* files
tests/     Python tests: scripts/ covers the exact_py scripts and tools/, repo/ covers the profile, hooks, and configs; _loader.py locates the repo and imports scripts
tools/     dev-only scripts run from the repo: pi_lint_extensions.py, pi_provider_catalog.py
.github/   the Windows CI workflow
```

Source paths in this document are relative to `home/` unless they start with `tests/`, `tools/`, or `.github/`. `chezmoi source-path` prints `home/`; the repo root is `{{ .chezmoi.workingTree }}`, which is where `cm cd` goes.

Notable source → deployed mappings:

| Source | Deployed |
|---|---|
| `dot_local/exact_scripts/exact_py/` | `~/.local/scripts/py/` (on `PATH`) |
| `dot_pi/private_agent/exact_extensions/` | `~/.pi/agent/extensions/` |
| `dot_pi/private_agent/exact_skills/` | `~/.pi/agent/skills/` |
| `dot_pi/private_agent/private_APPEND_SYSTEM.md` | `~/.pi/agent/APPEND_SYSTEM.md` (mode 0600) |
| `dot_pi/private_agent/modify_private_settings.json` | `~/.pi/agent/settings.json` (merged, mode 0600) |
| `dot_config/opencode/private_opencode.json` | `~/.config/opencode/opencode.json` |

```
dot_profile               Shell env for bash/zsh (PATH, aliases: pix, piex)
dot_zshenv, dot_zprofile  zsh startup files; both defer PATH to dot_profile
private_dot_{bashrc,zshrc} Bash and Zsh rc files
private_dot_npmrc.tmpl    npm config
dot_config/private_pip/   pip config (`user = true`; deployed on Linux/Android only)
private_dot_termux/       Termux properties (Android only)
modify_private_dot_gitconfig    Git config (merged, mode 0600)
dot_config/modify_mimeapps.list, modify_konsolerc  Merged into existing configs
dot_config/nvim/          Neovim minimal Lua config (zero plugins)
dot_config/yazi/          Yazi file manager
dot_config/lf/            lf file manager (wrap-around navigation)
dot_config/powershell/    PowerShell profile + Utils.psm1 module
dot_config/opencode/      opencode config (Pi skills, Command Code provider)
dot_config/Code/User/     VS Code settings + snippets
dot_config/systemd/user/  Linux systemd user services (dsh-web)
dot_pi/private_agent/     Pi config (deployed as ~/.pi/agent, mode 0700 to match what pi creates)
dot_pi/private_agent/exact_skills/exact_brainstorming/  Holds its Superpowers attribution and license
dot_pi/private_agent/themes/            Pi themes, including flat.json
dot_local/exact_scripts/  Scripts, exact at every level (strays removed on apply): exact_py → py/, exact_sh → sh/, exact_ps1 → ps1/ (on PATH); exact_js → js/ (Node, playwright-core; not on PATH)
dot_local/exact_scripts/exact_py/  stdlib-only Python
dot_local/share/konsole/  Konsole profile + One Dark and One Light schemes
AppData/Local/            Windows Terminal settings (Windows only)
.chezmoi.toml.tmpl        chezmoi config
.chezmoiexternal.toml.tmpl  zsh plugin tarballs (non-Windows)
run_after_create-symlinks.sh.tmpl              Linux/Android: repair Code/User symlink each apply
run_onchange_after_systemd-user-reload.sh.tmpl Linux: reload user units
run_once_before_bootstrap-local-configs.ps1.tmpl    Windows: one-time bootstrap
run_onchange_after_create-junctions.ps1.tmpl        Windows: recreate junctions
```

`.chezmoiignore` keeps development files that sit beside deployed sources out of the home directory: `exact_py/AGENTS.md`, and the Pi extensions' `*.test.ts` files and `testlib/`. chezmoi leaves ignored targets alone even in an `exact_` directory, so a copy deployed before a rule existed stays until it is deleted by hand. It also keeps generated and runtime files out of chezmoi's managed set, including the files opencode writes under `~/.config/opencode/` (its `service.json` holds a password), `node_modules`, `__pycache__`, `*.pyc`, and logs. Never create, commit, or restore any of them.

## Project documents

Each fact has one home:

- `README.md`: purpose, installation, and visible usage.
- `AGENTS.md`: layout, conventions, constraints, and commands.
- `ARCHITECTURE.md`: the major components and how they fit together.
- `TODO.md`: unfinished work.

Write markdown with each paragraph and list item on one line. Tables, code blocks, and the layout tree keep their own lines.

When a change alters a fact, update the file that owns it in the same piece of work. These four files, `LICENSE`, and `.github/` sit outside `home/` and never deploy.

Keep `AGENTS.md` current without being asked: update it whenever paths, commands, conventions, constraints, or policies change, and keep it to those.

## Commands

```bash
chezmoi diff                                  # verify before applying
chezmoi status                                # deploy drift, including forgotten files
chezmoi execute-template --file home/<template>  # render a template without deploying
chezmoi apply --force <target-path>           # targeted deploy; a full apply is the user's call
python3 script.py --help                      # verify a new CLI script parses
python3 -m unittest discover -s tests         # from repo root
tools/pi_lint_extensions.py                   # --dir <name> lints one extension
tools/pi_provider_catalog.py                  # refresh the provider model catalogs
node --test                                   # per extension dir: runs every *.test.ts (Node >= 24)
```

The four provider catalogs under `exact_extensions/exact_providers/` are static: pi starts with `allowNetwork=false`, so a `fetchModels` overlay would only restore stale entries. `tools/pi_provider_catalog.py --check` reports drift for hyper, Command Code, and OpenDesign against their upstream sources and exits 1; without `--check` it rewrites the CATALOG arrays, keeping each file's curated display names, order, and exclusions. hyper publishes everything it needs at `/v1/models`; Command Code publishes only ids and context windows, so effort levels come from the command-code bundle's embedded catalog and vision flags and output caps from models.dev; OpenDesign publishes its ids and rates at `/api/v1/public/model-prices` without auth, with limits, vision flags and effort levels from models.dev, and its plan-gated models have no exclusion set. ClinePass's catalog stays hand-maintained from Cline's `clinePass` recommendations. A served model no source prices is reported and left written as is, never guessed. `--offline` reads the cached responses.

A test module imports `_loader` from `tests/`, so running one directly fails at import: tests run only through `discover`.

A test that needs a temporary directory calls `_loader.tempdir()` (Python) or `testlib/temp-dir.ts`'s `tempDir()` (extensions). Both remove it when the process exits; a raw `tempfile.mkdtemp()` or `mkdtempSync()` leaves one behind per run, and the suite had accumulated thousands in `TMPDIR`.

Before reporting done, run the checks for the area you changed:

- `exact_py`, `tools/`, the shell profile, hooks, or Pi and Yazi config: the Python tests.
- Provider catalogs: `tools/pi_provider_catalog.py --check`, then the extension tests.
- Extensions: `tools/pi_lint_extensions.py`, then `node --test`. `node --test` alone does not typecheck.
- Config: `chezmoi diff`.

Lint before `node --test` so extension imports resolve. Every link that points into a pi release lives outside the checkout, in `~/.local/state/pi_lint_extensions/layout`, and each extension dir gets a `node_modules` symlink to that real directory. A pi upgrade replaces the release, so those links go stale until the next lint run; chezmoi never sees them, and the linter repoints them. Keep it that way: a link in the source tree that points into a release makes every chezmoi command fail with `stat ...: no such file or directory` once an upgrade removes that release.

### CI

The only CI config is `.github/workflows/windows.yml`, which covers what Linux cannot test. Pushes that touch `home/`, `tests/`, or `tools/` start it. Run it by hand with `gh workflow run windows`.

The Windows `run_*.ps1.tmpl` hooks must stay ASCII. chezmoi falls back to Windows PowerShell 5.1 when pwsh is missing, writes the hooks without a BOM, and 5.1 decodes BOM-less files with the ANSI code page.

There are no linter or formatter configs and no Makefile. All other automation is chezmoi lifecycle hooks.

## Git and deployment

The user runs `chezmoi apply` and `sudo` in their own terminal; the agent never does. Make and verify each self-contained piece of work, then commit it on its own with explicit paths. Push only when explicitly asked.

When git is on `PATH`, `.chezmoi.toml.tmpl` turns on `autoAdd` and `autoCommit` with `autoPush = false`, so the user's apply may also commit source edits. Never commit secrets; they belong in OS credential stores.

chezmoi's own source is the authoritative reference. Clone it and grep `internal/chezmoi/` for mechanics and template functions, or `internal/cmd/` for commands: `git clone --depth 1 https://github.com/twpayne/chezmoi.git /tmp/chezmoi`

## Filesystem policy

Pi has no in-process sandbox or permissions extension here, so there are no `/permissions` modes and no status-line indicator. The boundary is in the kernel: the bubblewrap launchers `pi_sandbox` (`dot_local/exact_scripts/exact_py/executable_pi_sandbox.py`) and `pier_sandbox` (`…/executable_pier_sandbox.py`) wrap the whole process, with shared logic in `_sandbox.py`. `dot_profile` aliases them to `pix` and `piex`, so the bare `pi` and `pier` binaries stay unsandboxed. `PI_SANDBOX_MODE` or `PIER_SANDBOX_MODE` selects `ww` (the default), `ro` (the launch directory is read-only too), or `fa` (no sandbox).

- In `ww` and `ro` the root filesystem is read-only. Writes are allowed to the launch directory (the workspace, overridable with `PI_SANDBOX_WORKSPACE` or `PIER_SANDBOX_WORKSPACE`), the shared `~/.pi` agent state, caches, `~/.ssh/known_hosts`, and `/tmp`. Extra writable paths can be listed in `~/.config/pi_sandbox/rw` or `~/.config/pier_sandbox/rw`, or passed in `PI_SANDBOX_RW` or `PIER_SANDBOX_RW`.
- `$XDG_RUNTIME_DIR` is replaced by a private tmpfs, with only the container service socket, the ssh agent, and the Wayland compositor socket bound back in. Wayland is the only path to the clipboard, and a client there learns nothing about input aimed elsewhere; screen capture on KWin needs the portal on the system bus, which stays masked. Every other host IPC endpoint is masked after the writable binds, because each would let the tool act on the host. The one endpoint that cannot be masked is X11's abstract-namespace socket; the X server still refuses the handshake without a cookie.
- The tool gets its own PID and SysV IPC namespaces, so it cannot signal the user's processes or touch their shared memory. The system SSH config drop-in directory is masked.
- Both launchers point `CONTAINER_HOST` at the user's `podman.socket` when it exists, so containers run with the user's own permissions, outside the writable allowlist.
- The agent's own `bash` calls run with the account's full OS permissions. They are constrained only when the parent application was started through one of these launchers.

Keep this section to invariants. `_sandbox.py` and `dot_local/exact_scripts/exact_py/AGENTS.md` own the implementation detail.
