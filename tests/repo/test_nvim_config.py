"""Behavior checks for the minimal Neovim config that need a real nvim.

The config is Lua without a plugin manager, so it is loaded into a headless
nvim with only this repo on the runtimepath and exercised through its public
mappings and autocmds. Skipped where nvim is unavailable.
"""

import os
import shutil
import subprocess
import unittest

import _loader

NVIM = shutil.which("nvim")
NVIM_DIR = _loader.SOURCE / "dot_config" / "nvim"


@unittest.skipUnless(NVIM, "needs nvim")
class NvimCase(unittest.TestCase):
    def nvim(self, *args, env=None):
        cmd = [
            NVIM,
            "--headless",
            "-u",
            "NONE",
            "--cmd",
            f"set rtp^={NVIM_DIR}",
            *args,
        ]
        return subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=15)

    def lua(self, source):
        return self.nvim("-c", "lua " + source, "-c", "qa!")

    def fake_formatter(self, name, body):
        directory = _loader.tempdir()
        path = os.path.join(directory, name)
        with open(path, "w") as handle:
            handle.write("#!/bin/sh\n" + body)
        os.chmod(path, 0o755)
        return directory


class TestExternalFormatter(NvimCase):
    def write_with_formatter(self, formatter_body):
        directory = _loader.tempdir()
        target = os.path.join(directory, "sample.py")
        with open(target, "w") as handle:
            handle.write("x=1\n")
        bin_dir = self.fake_formatter("black", formatter_body)
        env = {**os.environ, "PATH": bin_dir}
        result = self.nvim(
            target,
            "-c", "set filetype=python",
            "-c", 'lua require("format")',
            "-c", "write",
            "-c", "qa!",
            env=env,
        )
        with open(target) as handle:
            return handle.read(), result

    def test_formatter_that_prints_to_stdout_updates_the_buffer(self):
        formatted, result = self.write_with_formatter("printf 'x = 1\\n'\n")
        self.assertEqual(formatted, "x = 1\n")
        self.assertNotIn("Formatter failed", result.stderr + result.stdout)

    def test_formatter_that_rewrites_a_temp_file_updates_the_buffer(self):
        formatted, result = self.write_with_formatter("printf 'x = 1\\n' > \"$1\"\n")
        self.assertEqual(formatted, "x = 1\n")
        output = result.stderr + result.stdout
        self.assertNotIn("Formatter failed", output)
        self.assertNotIn("changed since reading", output)


class TestTabMapping(NvimCase):
    def test_tab_still_jumps_snippet_placeholders(self):
        result = self.lua(
            'require("keymaps"); require("brackets"); '
            'local saved = vim.snippet.active; '
            'vim.snippet.active = function() return true end; '
            'local cb = vim.fn.maparg("<Tab>", "i", false, true).callback; '
            'local first = cb(); '
            'vim.snippet.active = function() return false end; '
            'local second = cb(); '
            'vim.snippet.active = saved; '
            'io.stdout:write("TAB:" .. tostring(first) .. "|" .. tostring(second) .. "\\n")'
        )
        self.assertIn("TAB:", result.stdout)
        first, second = result.stdout.split("TAB:", 1)[1].strip().split("|", 1)
        self.assertIn("snippet.jump", first)
        self.assertEqual(second, "<Tab>")


class TestBrackets(NvimCase):
    def type_line(self, filetype, text, keys):
        directory = _loader.tempdir()
        target = os.path.join(directory, "sample." + filetype)
        with open(target, "w") as handle:
            handle.write(text + "\n")
        result = self.nvim(
            "--cmd", "syntax on",
            target,
            "-c", f"set filetype={filetype}",
            "-c", 'lua require("brackets")',
            "-c", f'lua vim.api.nvim_feedkeys(vim.api.nvim_replace_termcodes("{keys}<Esc>", true, false, true), "xt", false)',
            "-c", 'lua io.stdout:write("LINE:" .. vim.api.nvim_get_current_line() .. "\\n")',
            "-c", "qa!",
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.split("LINE:", 1)[1].strip()

    def test_does_not_pair_inside_a_comment(self):
        self.assertEqual(self.type_line("lua", "-- comment", "A("), "-- comment(")

    def test_pairs_in_code(self):
        self.assertEqual(self.type_line("lua", "local x = ", "A("), "local x = ()")


class TestNetrwConfig(NvimCase):
    def test_gitignore_hide_is_configured(self):
        result = self.nvim(
            "--cmd", "packadd netrw",
            "-c", 'lua require("netrw")',
            "-c", 'lua io.stdout:write("HIDE:" .. tostring(vim.g.netrw_list_hide) .. "\\n")',
            "-c", "qa!",
        )
        self.assertIn("HIDE:", result.stdout)
        self.assertNotIn("HIDE:nil", result.stdout)


