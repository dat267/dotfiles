import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { initTheme } from "@earendil-works/pi-coding-agent";
import { registerToolToggle } from "./index.ts";
import { ENTRY_TYPE } from "./toggles.ts";
import { makeFakePi } from "../testlib/fake-pi.ts";

// The dialog asks pi for its list theme, which needs an initialized theme.
initTheme("flat");

const TOOLS = [
	{ name: "read", exposure: "direct", sourceInfo: { path: "builtin:read", source: "builtin" } },
	{ name: "bash", exposure: "direct", sourceInfo: { path: "builtin:bash", source: "builtin" } },
	{ name: "echo", exposure: "direct", sourceInfo: { path: "/x/echo.ts", source: "extension" } },
	{ name: "powershell", exposure: "direct", sourceInfo: { path: "builtin:powershell", source: "builtin" } },
	{ name: "secret", exposure: "hidden", sourceInfo: { path: "builtin:secret", source: "builtin" } },
];

// pi's selection here: powershell is registered everywhere but pi activates it
// only on native Windows.
const BASE = ["read", "bash", "echo"];

/** A fake whose custom() drives the returned component, like the real TUI. */
function setup(options: { entries?: unknown[]; mode?: string; activeTools?: string[] } = {}) {
	const fake = makeFakePi({
		tools: TOOLS,
		entries: options.entries,
		activeTools: options.activeTools ?? [...BASE],
	});
	registerToolToggle(fake.pi);
	fake.ctx.mode = options.mode ?? "tui";
	let component: any;
	let opened = 0;
	fake.ctx.ui.custom = async (factory: any) => {
		opened += 1;
		const done = (value?: unknown) => {
			component.closed = value;
		};
		component = factory({ requestRender: () => {} }, fake.ctx.ui.theme, {}, done);
	};
	return { fake, opened: () => opened, component: () => component };
}

const active = (fake: ReturnType<typeof makeFakePi>) =>
	fake.calls.all.filter((c) => c.kind === "setActiveTools").map((c) => c.names);
const saved = (fake: ReturnType<typeof makeFakePi>) =>
	fake.calls.entries.filter((e) => e.entryType === ENTRY_TYPE).map((e) => e.data);
/** Drop the theme's styling so a rendered line can be matched as text. */
const plain = (lines: string[]) => lines.join("\n").replace(/\u001b\[[0-9;]*m/g, "");

void describe("tool-toggle registration", () => {
	void it("registers a /tools command", () => {
		const { fake } = setup();
		assert.equal(typeof fake.commands.tools?.handler, "function");
		assert.match(fake.commands.tools.description, /turn tools/i);
	});

	void it("leaves pi's selection alone when the branch has no saved state", async () => {
		const { fake } = setup();
		await fake.emit("session_start", {});
		assert.deepEqual(active(fake), [], "no setActiveTools: the defaultTools setting stays authoritative");
	});

	void it("restores the saved deltas on session start", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		assert.deepEqual(active(fake), [["read", "echo"]]);
	});

	void it("restores a tool the user turned on", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: ["powershell"], disabled: [] } }],
		});
		await fake.emit("session_start", {});
		assert.deepEqual(active(fake), [["read", "bash", "echo", "powershell"]]);
	});

	void it("restores again after tree navigation", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		fake.ctx.sessionManager.getBranch = () => [
			{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["read"] } },
		];
		await fake.emit("session_tree", {});
		assert.deepEqual(active(fake).at(-1), ["bash", "echo"], "the landed-on branch wins");
	});

	void it("returns to pi's selection when the landed-on branch has no saved state", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		fake.ctx.sessionManager.getBranch = () => [];
		await fake.emit("session_tree", {});
		assert.deepEqual(active(fake).at(-1), ["read", "bash", "echo"], "the old branch's delta must not leak");
	});

	void it("refuses outside the interactive TUI", async () => {
		for (const mode of ["print", "json", "rpc"]) {
			const { fake, opened } = setup({ mode });
			await fake.runCommand("tools");
			assert.equal(opened(), 0, `${mode} must not open a dialog`);
			assert.match(fake.calls.notifies[0].message, /interactive/i);
			assert.equal(fake.calls.notifies[0].level, "error");
		}
	});

	void it("opens a dialog listing every toggleable tool", async () => {
		const { fake, opened, component } = setup();
		await fake.runCommand("tools");
		assert.equal(opened(), 1);
		const rendered = plain(component().render(80));
		for (const name of ["read", "bash", "echo", "powershell"]) {
			assert.match(rendered, new RegExp(name));
		}
		assert.doesNotMatch(rendered, /secret/, "a hidden tool is not offered");
	});

	void it("frames the tool list with a rule above and below, as /settings does", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		const lines = plain(component().render(80)).split("\n");
		const rules = lines.flatMap((line, index) => (/^─+$/.test(line.trimEnd()) ? [index] : []));
		assert.equal(rules.length, 2, "exactly one rule above and one below the list");
		const first = lines.findIndex((line) => /\bread\b/.test(line));
		const last = lines.findIndex((line) => /\bpowershell\b/.test(line));
		assert.ok(rules[0]! < first && rules[1]! > last, "the rules bracket the rows");
	});

	it("filters the list as the user types", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		assert.match(plain(component().render(80)), /bash/, "every tool is listed first");
		component().handleInput("p");
		component().handleInput("o");
		component().handleInput("w");
		const filtered = plain(component().render(80));
		assert.match(filtered, /powershell/, "the match stays");
		assert.doesNotMatch(filtered, /\bbash\b/, "the rest is filtered out");
		assert.match(filtered, /Type to filter/, "the hint says typing filters");
	});

	it("toggles the filtered tool, not the first one in the unfiltered list", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		// "echo" narrows the list to one entry; Enter confirms it. Space cannot
		// do it here because with a query typed it is a character, not a
		// selection key, so it stays usable in a filter.
		for (const char of "echo") component().handleInput(char);
		component().handleInput("\r");
		// powershell was never in pi's selection, so it stays out either way.
		assert.deepEqual(active(fake), [["read", "bash"]]);
		assert.deepEqual(saved(fake), [{ enabled: [], disabled: ["echo"] }]);
	});

	it("keeps a space from typing once the query is empty", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		// No query: space still toggles, as before filtering existed.
		component().handleInput(" ");
		assert.deepEqual(active(fake), [["bash", "echo"]]);
	});

	void it("shows pi's own inactive tools as disabled before any toggle", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		const rendered = plain(component().render(80));
		assert.match(rendered, /powershell\s+disabled/);
		assert.match(rendered, /bash\s+enabled/);
	});

	void it("applies and persists a toggle as it happens", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		// The list starts on the first tool; space cycles its value.
		component().handleInput(" ");
		assert.deepEqual(active(fake), [["bash", "echo"]]);
		assert.deepEqual(saved(fake), [{ enabled: [], disabled: ["read"] }]);
	});

	void it("does not activate tools pi left off", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		component().handleInput("\u001b[B"); // what a terminal sends for the down arrow
		component().handleInput(" ");
		assert.deepEqual(active(fake), [["read", "echo"]]);
		assert.deepEqual(saved(fake), [{ enabled: [], disabled: ["bash"] }]);
	});

	void it("turns on a tool pi left inactive", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		component().handleInput("\u001b[B");
		component().handleInput("\u001b[B");
		component().handleInput("\u001b[B"); // powershell
		component().handleInput(" ");
		assert.deepEqual(active(fake), [["read", "bash", "echo", "powershell"]]);
		assert.deepEqual(saved(fake), [{ enabled: ["powershell"], disabled: [] }]);
	});

	void it("toggles a tool back on", async () => {
		const { fake, component } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["read"] } }],
		});
		await fake.emit("session_start", {});
		await fake.runCommand("tools");
		component().handleInput(" ");
		assert.deepEqual(active(fake).at(-1), ["read", "bash", "echo"]);
		assert.deepEqual(saved(fake), [{ enabled: ["read"], disabled: [] }]);
	});

	void it("closes on escape without changing anything", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		component().handleInput("\u001b");
		assert.deepEqual(fake.calls.entries, []);
		assert.deepEqual(active(fake), []);
	});

	void it("keeps a newly added tool on pi's default, not on an older recording", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		// powershell is in the catalog but pi left it off; the saved entry says
		// nothing about it, so it stays off instead of being switched on.
		assert.deepEqual(active(fake)[0], ["read", "echo"]);
	});
});
