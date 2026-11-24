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
	{ name: "secret", exposure: "hidden", sourceInfo: { path: "builtin:secret", source: "builtin" } },
];

/** A fake whose custom() drives the returned component, like the real TUI. */
function setup(options: { entries?: unknown[]; mode?: string } = {}) {
	const fake = makeFakePi({ tools: TOOLS, entries: options.entries });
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

	void it("restores the disabled set on session start", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		assert.deepEqual(active(fake), [["read", "echo"]]);
	});

	void it("restores again after tree navigation", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		fake.ctx.sessionManager.getBranch = () => [
			{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["read"] } },
		];
		await fake.emit("session_tree", {});
		assert.deepEqual(active(fake).at(-1), ["bash", "echo"], "the landed-on branch wins");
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
		const rendered = component().render(80).join("\n");
		for (const name of ["read", "bash", "echo"]) assert.match(rendered, new RegExp(name));
		assert.doesNotMatch(rendered, /secret/, "a hidden tool is not offered");
	});

	void it("applies and persists a toggle as it happens", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		// The list starts on the first tool; space cycles its value.
		component().handleInput(" ");
		assert.deepEqual(active(fake), [["bash", "echo"]]);
		assert.deepEqual(saved(fake), [{ disabled: ["read"] }]);
	});

	void it("moves the cursor and toggles the second tool", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		component().handleInput("\u001b[B"); // what a terminal sends for the down arrow
		component().handleInput(" ");
		assert.deepEqual(active(fake), [["read", "echo"]]);
		assert.deepEqual(saved(fake), [{ disabled: ["bash"] }]);
	});

	void it("toggles a tool back on", async () => {
		const { fake, component } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["read"] } }],
		});
		await fake.emit("session_start", {});
		await fake.runCommand("tools");
		component().handleInput(" ");
		assert.deepEqual(active(fake).at(-1), ["read", "bash", "echo"]);
		assert.deepEqual(saved(fake), [{ disabled: [] }]);
	});

	void it("closes on escape without changing anything", async () => {
		const { fake, component } = setup();
		await fake.runCommand("tools");
		component().handleInput("\u001b");
		assert.deepEqual(fake.calls.entries, []);
		assert.deepEqual(active(fake), []);
	});

	void it("keeps a newly added tool enabled, because the disabled set is what is stored", async () => {
		const { fake } = setup({
			entries: [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["bash"] } }],
		});
		await fake.emit("session_start", {});
		assert.deepEqual(active(fake)[0], ["read", "echo"]);
	});
});
