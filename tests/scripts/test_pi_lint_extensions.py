"""Tests for pi_lint_extensions: per-extension tsc --strict as a regular,
one-command practice. The pure seams (discovery, command planning, exit
aggregation) are tested directly; the filesystem effects run against tmp.
"""

import contextlib
import io
import os
import pathlib
import subprocess
import tempfile
import unittest
from unittest.mock import patch

import _loader

_Path = pathlib.Path

pi_lint = _loader.load("pi_lint_extensions")

TS = pi_lint.TSC_VERSION


class PiplineCase(unittest.TestCase):
	def setUp(self):
		self.tmp = tempfile.mkdtemp(prefix="pi-lint-test-")
		self.addCleanup(lambda: __import__("shutil").rmtree(self.tmp, ignore_errors=True))
		self.root = _Path(self.tmp)

	def make_ext(self, name, files):
		"""Fixture: an extension dir with the given .ts files."""
		d = self.root / "home" / "dot_pi" / "private_agent" / "exact_extensions" / name
		d.mkdir(parents=True, exist_ok=True)
		for f in files:
			(d / f).write_text("export {};\n")
		return d


class TestDiscovery(PiplineCase):
	def test_finds_extension_dirs_containing_typescript(self):
		self.make_ext("exact_sample", ["index.ts"])
		self.make_ext("exact_empty", [])
		pi_root = self.root / "home" / "dot_pi" / "private_agent" / "exact_extensions"
		(pi_root / "not-an-ext.txt").write_text("x")
		self.assertEqual(pi_lint.discover_extensions(self.root), ["exact_sample"])

	def test_sorted_and_skips_node_modules(self):
		self.make_ext("exact_usage", ["index.ts"])
		self.make_ext("exact_modeldefault", ["index.ts"])
		ext = self.make_ext("exact_sample", ["index.ts"])
		(ext / "node_modules" / "pi").mkdir(parents=True)
		(ext / "node_modules" / "pi" / "stray.ts").write_text("x")
		self.assertEqual(
			pi_lint.discover_extensions(self.root),
			["exact_modeldefault", "exact_sample", "exact_usage"],
		)


class TestCommandPlanning(PiplineCase):
	def test_strict_flags_and_all_ts_files(self):
		d = self.make_ext("exact_sample", ["index.ts", "index.test.ts"])
		cmd = pi_lint.plan_command(d, _Path("/cache/tsc"), node="node")
		# node runs tsc's JS entry itself: no shebang, no .bin shim.
		self.assertEqual(cmd[0:2], ["node", str(_Path("/cache/tsc"))])
		for flag in ("--noEmit", "--strict", "--noUnusedLocals", "--noUnusedParameters"):
			self.assertIn(flag, cmd, flag)
		self.assertEqual(cmd[-2:], [str(d / "index.test.ts"), str(d / "index.ts")])

	def test_node_is_resolved_through_which(self):
		d = self.make_ext("exact_sample", ["index.ts"])
		with patch.object(pi_lint.shutil, "which", return_value=r"C:\node\node.exe"):
			cmd = pi_lint.plan_command(d, _Path("tsc"))
		self.assertEqual(cmd[0], r"C:\node\node.exe")


class TestEnsureTypescript(PiplineCase):
	def tsc_path(self, cache):
		return cache / "node_modules" / "typescript" / "bin" / "tsc"

	def test_cached_install_skips_npm(self):
		cache = self.root / "cache"
		tsc = self.tsc_path(cache)
		tsc.parent.mkdir(parents=True)
		tsc.write_text("")

		def no_run(cmd, cwd):
			raise AssertionError("npm must not run when tsc is cached")

		self.assertEqual(pi_lint.ensure_typescript(no_run, cache=cache), tsc)

	def test_installs_pinned_version_into_cache(self):
		cache = self.root / "cache"
		seen = []

		def fake_npm(cmd, cwd):
			seen.append(cmd)
			tsc = self.tsc_path(cache)
			tsc.parent.mkdir(parents=True)
			tsc.write_text("")
			return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

		tsc = pi_lint.ensure_typescript(fake_npm, cache=cache, npm="npm")
		self.assertEqual(tsc, self.tsc_path(cache))
		self.assertEqual(seen[0][0:4], ["npm", "install", "--prefix", str(cache)])
		self.assertEqual(seen[0][-1], f"typescript@{TS}")

	def test_failed_install_exits_with_output(self):
		def failing_npm(cmd, cwd):
			return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="ENOTFOUND")

		with self.assertRaises(SystemExit) as cm:
			pi_lint.ensure_typescript(failing_npm, cache=self.root / "cache", npm="npm")
		self.assertIn("ENOTFOUND", str(cm.exception.code))

	def test_cache_follows_xdg_and_version(self):
		with patch.dict(pi_lint.os.environ, {"XDG_CACHE_HOME": str(self.root)}):
			self.assertEqual(pi_lint.typescript_cache(),
				self.root / "pi_lint_extensions" / f"typescript-{TS}")


class TestResolvePiPackage(unittest.TestCase):
	"""Managed releases take precedence over fixed and global npm prefixes.
	Every probe is injected so real installations cannot leak into fixtures.
	"""

	def setUp(self):
		self.tmp = tempfile.mkdtemp(prefix="pi-lint-test-")
		self.addCleanup(lambda: __import__("shutil").rmtree(self.tmp, ignore_errors=True))

	def pkg(self, rel):
		d = _Path(self.tmp) / rel / "@earendil-works" / "pi-coding-agent"
		d.mkdir(parents=True, exist_ok=True)
		return d

	def resolve(self, **kwargs):
		"""resolve_pi_package with all three probes pinned under self.tmp."""
		kwargs.setdefault("local_root", _Path(self.tmp) / "local-node-modules")
		kwargs.setdefault("windows_root", _Path(self.tmp) / "no-apps")
		kwargs.setdefault("global_root", _Path(self.tmp) / "global-node-modules")
		with patch.dict(os.environ, {"PI_MANAGED_INSTALL_ROOT": str(_Path(self.tmp) / "managed")}):
			return pi_lint.resolve_pi_package(**kwargs)

	def test_managed_release_wins_over_legacy_install(self):
		root = _Path(self.tmp) / "managed"
		managed = self.pkg("managed/releases/1.0.3/node_modules")
		(root / "current-version").write_text("1.0.3\n")
		self.pkg("local-node-modules")
		self.assertEqual(self.resolve(), managed)

	def test_missing_managed_release_falls_back_to_legacy_install(self):
		root = _Path(self.tmp) / "managed"
		root.mkdir()
		(root / "current-version").write_text("missing\n")
		local = self.pkg("local-node-modules")
		self.assertEqual(self.resolve(), local)

	def test_managed_version_cannot_escape_release_directory(self):
		root = _Path(self.tmp) / "managed"
		root.mkdir()
		(root / "current-version").write_text("../../outside\n")
		local = self.pkg("local-node-modules")
		self.assertEqual(self.resolve(), local)

	def test_managed_install_does_not_invoke_npm(self):
		root = _Path(self.tmp) / "managed"
		managed = self.pkg("managed/releases/1.0.3/node_modules")
		(root / "current-version").write_text("1.0.3\n")
		with patch.object(pi_lint.subprocess, "run", side_effect=AssertionError("npm must not run")):
			self.assertEqual(self.resolve(global_root=None), managed)

	def test_global_root_when_no_fixed_prefix_has_pi(self):
		self.pkg("global-node-modules")
		self.assertEqual(
			self.resolve(),
			_Path(self.tmp) / "global-node-modules" / "@earendil-works" / "pi-coding-agent")

	def test_local_prefix_wins_when_present(self):
		local = self.pkg("local-node-modules")
		self.pkg("global-node-modules")
		self.assertEqual(self.resolve(), local)

	def test_windows_apps_prefix_is_probed(self):
		windows = self.pkg("apps-pi-node-modules")
		self.assertEqual(
			self.resolve(windows_root=_Path(self.tmp) / "apps-pi-node-modules"), windows)

	def test_local_prefix_wins_over_windows_prefix(self):
		local = self.pkg("local-node-modules")
		self.pkg("apps-pi-node-modules")
		self.assertEqual(
			self.resolve(windows_root=_Path(self.tmp) / "apps-pi-node-modules"), local)

	def test_missing_global_root_is_skipped_not_fatal(self):
		local = self.pkg("local-node-modules")
		self.assertEqual(self.resolve(global_root=_Path(self.tmp) / "no-such-root"), local)

	def test_clear_exit_when_no_install_has_pi(self):
		with self.assertRaises(SystemExit) as ctx:
			self.resolve(
				local_root=_Path(self.tmp) / "no-local",
				windows_root=_Path(self.tmp) / "no-apps",
				global_root=_Path(self.tmp) / "no-global",
			)
		self.assertIn("pi package", str(ctx.exception.code))

	def test_npm_is_not_invoked_when_a_fixed_prefix_matches(self):
		"""A Windows run must not shell out to npm when ~/Apps/pi already has pi."""
		local = self.pkg("local-node-modules")
		with patch.object(pi_lint.subprocess, "run",
		                  side_effect=AssertionError("npm must not run")):
			self.assertEqual(self.resolve(global_root=None), local)


class TestDeps(PiplineCase):
	def setUp(self):
		super().setUp()
		self.pi_pkg = self.root / "pi-pkg"
		(self.pi_pkg / "node_modules" / "@types" / "node").mkdir(parents=True)
		self.layout = self.root / "layout"

	def ensure(self, d):
		return pi_lint.ensure_deps(d, self.pi_pkg, layout=self.layout)

	def test_keeps_every_release_link_out_of_the_extension_dir(self):
		# chezmoi stats every source entry, so a link in the checkout that points
		# into a release makes every chezmoi command fail once an upgrade removes
		# that release. The extension dir holds one link to a real directory.
		d = self.make_ext("exact_modeldefault", ["index.ts"])
		self.assertTrue(self.ensure(d))
		nm = d / "node_modules"
		self.assertTrue(nm.is_symlink())
		self.assertTrue(pi_lint.points_at(nm, self.layout))
		self.assertTrue(os.path.isdir(nm))

	def test_creates_package_and_types_symlinks(self):
		d = self.make_ext("exact_modeldefault", ["index.ts"])
		self.assertTrue(self.ensure(d))
		link = d / "node_modules" / "@earendil-works" / "pi-coding-agent"
		self.assertTrue(link.is_dir())
		self.assertTrue((d / "node_modules" / "@types" / "node").exists())

	def test_links_every_scoped_package_the_pi_package_ships(self):
		# Extensions import @earendil-works/pi-ai and pi-tui, which the pi
		# package vendors under its own node_modules — unresolved, every model
		# type degrades to any and tsc drowns in TS7006/TS2307.
		for pkg in ("pi-ai", "pi-tui"):
			(self.pi_pkg / "node_modules" / "@earendil-works" / pkg).mkdir(parents=True)
		d = self.make_ext("exact_providers", ["index.ts"])
		self.assertTrue(self.ensure(d))
		for pkg in ("pi-ai", "pi-tui"):
			self.assertTrue((d / "node_modules" / "@earendil-works" / pkg).is_dir())

	def test_links_hoisted_dependencies_from_managed_release(self):
		modules = self.root / "managed" / "node_modules"
		self.pi_pkg = modules / "@earendil-works" / "pi-coding-agent"
		self.pi_pkg.mkdir(parents=True)
		for pkg in ("pi-ai", "pi-tui"):
			(modules / "@earendil-works" / pkg).mkdir()
		(modules / "@types" / "node").mkdir(parents=True)
		d = self.make_ext("exact_providers", ["index.ts"])
		self.ensure(d)
		for pkg in ("pi-ai", "pi-tui"):
			self.assertTrue(pi_lint.points_at(d / "node_modules" / "@earendil-works" / pkg,
			                                modules / "@earendil-works" / pkg))
		self.assertTrue((d / "node_modules" / "@types" / "node").is_dir())

	def test_no_op_when_already_set_up(self):
		d = self.make_ext("exact_modeldefault", ["index.ts"])
		self.ensure(d)
		self.assertFalse(self.ensure(d))

	def test_repoints_a_link_left_dangling_by_a_node_upgrade(self):
		# The old npm global path is gone; exists() is false for the stale link,
		# and recreating it blindly used to die with FileExistsError.
		d = self.make_ext("exact_modeldefault", ["index.ts"])
		link = d / "node_modules" / "@earendil-works" / "pi-coding-agent"
		link.parent.mkdir(parents=True)
		os.symlink(self.root / "gone-v24.20.0" / "pi-coding-agent", link)
		self.assertFalse(link.exists())
		self.assertTrue(self.ensure(d))
		self.assertTrue(link.is_dir())
		self.assertTrue(pi_lint.points_at(link, self.pi_pkg))

	def test_repoints_a_link_to_a_previous_pi_fix_prefix(self):
		d = self.make_ext("exact_modeldefault", ["index.ts"])
		old = self.root / "nvm-node-modules" / "pi-coding-agent"
		old.mkdir(parents=True)
		link = d / "node_modules" / "@earendil-works" / "pi-coding-agent"
		link.parent.mkdir(parents=True)
		os.symlink(old, link)
		self.assertTrue(self.ensure(d))
		self.assertTrue(pi_lint.points_at(link, self.pi_pkg))

	def test_leaves_a_real_directory_in_place(self):
		# A user's own node_modules is not ours to delete.
		d = self.make_ext("exact_modeldefault", ["index.ts"])
		link = d / "node_modules" / "@earendil-works" / "pi-coding-agent"
		link.mkdir(parents=True)
		self.ensure(d)
		self.assertTrue(link.is_dir())
		self.assertFalse(link.is_symlink())

	def test_prunes_a_package_link_left_dangling_by_an_older_release(self):
		# A release that shipped a package the current one does not leave the
		# link behind. It is invisible to tsc but visible to every tool that
		# walks the tree, chezmoi included, which dies on the missing target.
		d = self.make_ext("exact_footer", ["index.ts"])
		stale = d / "node_modules" / "@earendil-works" / "chord"
		stale.parent.mkdir(parents=True)
		os.symlink(self.root / "gone-release" / "chord", stale)
		self.assertTrue(self.ensure(d))
		self.assertFalse(stale.is_symlink())
		self.assertFalse(stale.exists())

	def test_keeps_a_real_directory_no_release_ships(self):
		d = self.make_ext("exact_footer", ["index.ts"])
		kept = d / "node_modules" / "@earendil-works" / "chord"
		kept.mkdir(parents=True)
		self.ensure(d)
		self.assertTrue(kept.is_dir())

	def test_survives_a_package_link_left_dangling_by_a_pi_upgrade(self):
		# The upgrade removed the old release, so the layout's package links
		# dangle until the next lint run. The extension dir must still resolve to
		# a real directory, or chezmoi fails with ENOENT before it can run.
		d = self.make_ext("exact_footer", ["index.ts"])
		self.ensure(d)
		pkg = self.layout / "@earendil-works" / "pi-tui"
		pkg.parent.mkdir(parents=True, exist_ok=True)
		os.symlink(self.root / "gone-release" / "pi-tui", pkg)
		self.assertFalse(pkg.exists())
		self.assertTrue(os.path.isdir(d / "node_modules"))

	def test_replaces_the_old_per_extension_layout(self):
		# The earlier layout was a real node_modules dir holding the links. It is
		# this tool's own, so it is replaced rather than left to dangle.
		d = self.make_ext("exact_footer", ["index.ts"])
		old = d / "node_modules" / "@earendil-works" / "pi-tui"
		old.parent.mkdir(parents=True)
		os.symlink(self.root / "gone-release" / "pi-tui", old)
		self.assertTrue(self.ensure(d))
		self.assertTrue((d / "node_modules").is_symlink())
		self.assertFalse(old.is_symlink())

	def test_leaves_a_node_modules_with_real_files_alone(self):
		# A caller that installed its own packages keeps them.
		d = self.make_ext("exact_footer", ["index.ts"])
		(d / "node_modules" / "left-pad").mkdir(parents=True)
		(d / "node_modules" / "left-pad" / "index.js").write_text("")
		self.ensure(d)
		self.assertFalse((d / "node_modules").is_symlink())
		self.assertTrue((d / "node_modules" / "left-pad" / "index.js").is_file())

	def test_prunes_a_dangling_types_link(self):
		d = self.make_ext("exact_footer", ["index.ts"])
		stale = d / "node_modules" / "@types" / "gone"
		stale.parent.mkdir(parents=True)
		os.symlink(self.root / "gone-types", stale)
		self.ensure(d)
		self.assertFalse(stale.is_symlink())


class TestAggregation(PiplineCase):
	def setUp(self):
		super().setUp()
		# Hermetic: never probe the machine's npm installs from these tests.
		self.fake_pkg = self.root / "pi-pkg"
		(self.fake_pkg / "node_modules" / "@types" / "node").mkdir(parents=True)

	def test_reports_each_directory(self):
		self.make_ext("exact_a", ["index.ts"])
		self.make_ext("exact_b", ["index.ts"])
		seen_cwd = []

		def fake_run(cmd, cwd, **kw):
			seen_cwd.append(cwd)
			ok = "exact_a" in " ".join(cmd)
			return subprocess.CompletedProcess(
				cmd, 0 if ok else 1, stdout="" if ok else "error TS2322: bad", stderr="")

		results = pi_lint.run_lint(self.root, runner=fake_run, pi_pkg=self.fake_pkg, tsc=_Path("tsc"),
			layout=self.root / "layout")
		self.assertEqual({name: ok for name, ok, _ in results}, {"exact_a": True, "exact_b": False})
		# tsc resolves --types from the cwd, so each lint must run IN its dir.
		self.assertEqual(seen_cwd, [self.root / "home" / "dot_pi" / "private_agent" / "exact_extensions" / "exact_a",
			self.root / "home" / "dot_pi" / "private_agent" / "exact_extensions" / "exact_b"])

	def test_exit_code_zero_only_when_all_pass(self):
		self.assertEqual(pi_lint.exit_code([("a", True, ""), ("b", True, "")]), 0)
		self.assertEqual(pi_lint.exit_code([("a", True, ""), ("b", False, "err")]), 1)


class TestMain(PiplineCase):
	"""main() is the gate the repo's own docs tell agents to run, so a run that
	linted nothing must not report success."""

	def invoke(self, argv):
		out, err = io.StringIO(), io.StringIO()
		fake_pkg = self.root / "pi-pkg"
		(fake_pkg / "node_modules" / "@types" / "node").mkdir(parents=True, exist_ok=True)

		def fake_run(cmd, **kwargs):
			return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

		with patch.object(pi_lint, "resolve_pi_package", return_value=fake_pkg), \
				patch.object(pi_lint, "ensure_typescript", return_value=_Path("tsc")), \
				patch.object(pi_lint, "layout_root", return_value=self.root / "layout"), \
				patch.object(pi_lint.subprocess, "run", fake_run), \
				contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
			code = pi_lint.main(["--root", str(self.root), *argv])
		return code, out.getvalue(), err.getvalue()

	def test_dir_flag_lints_only_that_directory(self):
		self.make_ext("exact_a", ["index.ts"])
		self.make_ext("exact_b", ["index.ts"])
		code, out, _ = self.invoke(["--dir", "exact_a"])
		self.assertEqual(code, 0)
		self.assertIn("PASS exact_a", out)
		self.assertNotIn("exact_b", out)

	def test_dir_that_matches_nothing_is_a_failure(self):
		self.make_ext("exact_a", ["index.ts"])
		code, _, err = self.invoke(["--dir", "exact_missing"])
		self.assertEqual(code, 1)
		self.assertIn("exact_missing", err)

	def test_linting_nothing_is_a_failure(self):
		# The extensions moved out of the deployed tree once already, and a
		# silent zero-directory run reported PASS while checking nothing.
		code, _, err = self.invoke([])
		self.assertEqual(code, 1)
		self.assertIn("no extensions", err)


