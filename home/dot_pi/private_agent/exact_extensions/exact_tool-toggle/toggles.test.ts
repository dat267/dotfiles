import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
	activeNames,
	ENTRY_TYPE,
	savedDisabled,
	settingsItems,
	toggleableTools,
	withToggle,
} from "./toggles.ts";

const TOOLS = [
	{ name: "read", exposure: "direct" },
	{ name: "bash", exposure: "direct" },
	{ name: "codemode", exposure: "codemode" },
	{ name: "secret", exposure: "hidden" },
];

void describe("toggleableTools", () => {
	void it("offers every tool the model can be told about", () => {
		assert.deepEqual(toggleableTools(TOOLS).map((t) => t.name), ["read", "bash", "codemode"]);
	});

	void it("leaves out hidden tools, which setActiveTools ignores", () => {
		assert.equal(toggleableTools(TOOLS).some((t) => t.name === "secret"), false);
	});

	void it("keeps a tool that declares no exposure", () => {
		assert.deepEqual(toggleableTools([{ name: "x" }]).map((t) => t.name), ["x"]);
	});
});

void describe("activeNames", () => {
	void it("activates everything when nothing is disabled", () => {
		assert.deepEqual(activeNames(TOOLS, []), ["read", "bash", "codemode"]);
	});

	void it("drops only the disabled names", () => {
		assert.deepEqual(activeNames(TOOLS, ["bash"]), ["read", "codemode"]);
	});

	void it("ignores a disabled name for a tool that no longer exists", () => {
		assert.deepEqual(activeNames(TOOLS, ["gone"]), ["read", "bash", "codemode"]);
	});
});

void describe("withToggle", () => {
	void it("disables and enables without mutating the input", () => {
		const start = new Set(["read"]);
		const off = withToggle(start, "bash", false);
		assert.deepEqual([...off].sort(), ["bash", "read"]);
		assert.deepEqual([...start], ["read"], "the previous set is left alone");
		assert.deepEqual([...withToggle(off, "read", true)], ["bash"]);
	});

	void it("is idempotent", () => {
		const off = new Set(["bash"]);
		assert.deepEqual([...withToggle(off, "bash", false)], ["bash"]);
		assert.deepEqual([...withToggle(off, "read", true)], ["bash"]);
	});
});

void describe("savedDisabled", () => {
	void it("returns undefined when the branch has no entry of ours", () => {
		assert.equal(savedDisabled([]), undefined);
		assert.equal(savedDisabled([{ type: "message", role: "user" }]), undefined);
		assert.equal(savedDisabled([{ type: "custom", customType: "other", data: { disabled: ["x"] } }]), undefined);
	});

	void it("reads the last entry on the branch", () => {
		const entries = [
			{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["bash"] } },
			{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["bash", "read"] } },
		];
		assert.deepEqual(savedDisabled(entries), ["bash", "read"]);
	});

	void it("keeps an empty set distinct from no set", () => {
		const entries = [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: [] } }];
		assert.deepEqual(savedDisabled(entries), [], "an empty set restores every tool, not pi's default");
	});

	void it("ignores a malformed payload instead of trusting it", () => {
		const entries = [
			{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["read"] } },
			{ type: "custom", customType: ENTRY_TYPE, data: { disabled: "read" } },
			{ type: "custom", customType: ENTRY_TYPE, data: null },
			{ type: "custom", customType: ENTRY_TYPE },
			null,
		];
		assert.deepEqual(savedDisabled(entries), ["read"]);
	});

	void it("keeps only string names", () => {
		const entries = [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["read", 7, null] } }];
		assert.deepEqual(savedDisabled(entries), ["read"]);
	});
});

void describe("settingsItems", () => {
	void it("marks each tool with its state", () => {
		assert.deepEqual(settingsItems(TOOLS, new Set(["bash"])), [
			{ id: "read", label: "read", currentValue: "enabled", values: ["enabled", "disabled"] },
			{ id: "bash", label: "bash", currentValue: "disabled", values: ["enabled", "disabled"] },
			{ id: "codemode", label: "codemode", currentValue: "enabled", values: ["enabled", "disabled"] },
		]);
	});
});
