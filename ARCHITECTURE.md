# Architecture

This repository holds a chezmoi source tree in `home/`, which `.chezmoiroot` names as the source root, with the tests (`tests/`), development tools (`tools/`), CI, and documentation beside it where they cannot deploy. chezmoi reads each path's name and attributes and turns it into a file, a directory, or a lifecycle action in the home directory. [AGENTS.md](AGENTS.md) covers the naming conventions and everyday commands; this document covers the major components and how they fit together.

## From source to home directory

- **Filename prefixes** (`dot_`, `private_`, `executable_`, `modify_`, `exact_`) set the target path, file mode, merge behavior, and whether a directory is exact. [AGENTS.md](AGENTS.md) lists them.
- **Templates** (`*.tmpl`) are Go templates that fill in platform-specific values and guard platform-specific content.
- **`.chezmoiignore`** decides which sources apply on each OS, and keeps runtime state, generated files, and the few development files that sit beside deployed sources out of the managed set.
- **Hooks** (`run_once_`, `run_onchange_`, `run_`) handle bootstrap and post-deploy work that a static file cannot express. Templates and `.chezmoiignore` gate them by platform.
- **`.chezmoi.toml.tmpl`** configures chezmoi itself. When git is available, it turns on auto-add and auto-commit of source edits and leaves pushing manual.

Linux, Windows, and Android (Termux) share most of the configuration. Templates and ignore rules isolate what is OS-specific. A Windows CI workflow covers the Windows npm installs and command launchers, which cannot be tested on Linux.

## Components

### Shell and desktop

`dot_profile`, the shell rc files, and the editor, terminal, and application configs make up the interactive environment. `dot_local/exact_scripts/` puts helper commands on `PATH`. Its `exact_py/` subtree deploys to `~/.local/scripts/py/` and holds standard-library-only Python tools with `unittest` coverage.

### Pi and opencode

`dot_pi/private_agent/` holds Pi's settings, themes, extensions, and skills. Extensions deploy to `~/.pi/agent/extensions/` and skills to `~/.pi/agent/skills/`, which opencode's config also points at. That config registers the Command Code provider against its OpenAI-compatible endpoint, reading `COMMAND_CODE_API_KEY` or `CMD_API_KEY`.

The extensions register the Command Code, ClinePass and hyper providers, sync each session onto the default model, draw the footer, push a notification when Pi settles, shorten compaction for DeepSeek models by replaying the previous provider request so the server's prefix cache covers the history, turn tools on and off from inside the TUI with `/tools`, and schedule prompt loops with `/loop` on a five-field cron plus a self-paced wakeup tool.

Each provider keeps its models in a static catalog under `exact_providers/`, because pi starts with `allowNetwork=false` and a `fetchModels` overlay would restore stale entries from the models store. `tools/pi_provider_catalog.py` refreshes those catalogs from the upstream sources and preserves the curation each file carries: display names, order, and an exclusion set that keeps a served but plan-gated or dominated model out of `buildModels()`.

`modify_private_settings.json` merges the managed settings into `settings.json` instead of replacing it, so settings Pi or the user wrote survive, and keeps the file at 0600, the mode Pi writes. `models.json` is not managed: every model keeps the context window its provider catalog advertises.

The `flat` theme is the default: it paints no panel backgrounds and is written in 256-color indices and terminal defaults, so it follows the terminal's palette. `system` is still selectable.

### Sandboxed launchers

`pi_sandbox` and `pier_sandbox` are Python launchers that share their policy and argument handling through `_sandbox.py`. The shell aliases `pix` and `piex` run them, while the bare `pi` and `pier` commands stay unsandboxed. In sandboxed modes, bubblewrap is the process boundary: the root filesystem is read-only, only a short list of paths is writable, and host IPC endpoints are masked. [AGENTS.md](AGENTS.md) states the policy invariants, and `dot_local/exact_scripts/exact_py/AGENTS.md` covers the implementation.

### Lifecycle hooks

On Linux and Android, a hook repairs the VS Code `Code/User` symlink on every apply. On Linux, another reloads the systemd user manager when the service unit changes. On Windows, hooks bootstrap local configuration once and recreate junctions. They are kept apart from ordinary file rendering so each can be idempotent or run only on change.

## Verification

Python tests live in `tests/`: `tests/scripts/` covers the scripts and tools, and `tests/repo/` covers the shell profile, hooks, and Pi and Yazi configs by reading them from `home/`. Pi extensions keep their Node tests beside their code and are typechecked by `tools/pi_lint_extensions.py`. The Windows workflow also renders the templates and parses the PowerShell scripts. [AGENTS.md](AGENTS.md) lists the commands and the order to run them in.

## What is not source

Credentials and machine-local runtime state are not configuration. Secrets belong in OS credential stores, and chezmoi ignores generated files, package artifacts, caches, and opencode's runtime state.

Open work is in [TODO.md](TODO.md).
