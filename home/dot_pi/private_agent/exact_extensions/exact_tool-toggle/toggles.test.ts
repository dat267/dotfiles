import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
	disabledNames,
	ENTRY_TYPE,
	NO_DELTAS,
	savedDeltas,
	selectionFrom,
	settingsItems,
	toggleableTools,
	toggleDelta,
} from "./toggles.ts";

const TOOLS = [
	{ name: "read", exposure: "direct" },
	{ name: "bash", exposure: "direct" },
	{ name: "codemode", exposure: "codemode" },
	{ name: "powershell", exposure: "direct" },
	{ name: "secret", exposure: "hidden" },
];

const deltas = (enabled: string[] = [], disabled: string[] = []) => ({
	enabled: new Set(enabled),
	disabled: new Set(disabled),
});

void describe("toggleableTools", () => {
	void it("offers every tool the model can be told about", () => {
		assert.deepEqual(toggleableTools(TOOLS).map((t) => t.name), ["read", "bash", "codemode", "powershell"]);
	});

	void it("leaves out hidden tools, which setActiveTools ignores", () => {
		assert.equal(toggleableTools(TOOLS).some((t) => t.name === "secret"), false);
	});

	void it("keeps a tool that declares no exposure", () => {
		assert.deepEqual(toggleableTools([{ name: "x" }]).map((t) => t.name), ["x"]);
	});
});

void describe("selectionFrom", () => {
	void it("is pi's own selection when nothing was toggled", () => {
		assert.deepEqual(selectionFrom(TOOLS, ["read", "bash"]), ["read", "bash"]);
	});

	void it("keeps a tool pi left inactive off", () => {
		assert.equal(selectionFrom(TOOLS, ["read", "bash"]).includes("powershell"), false);
	});

	void it("applies both directions of the user's flips", () => {
		assert.deepEqual(
			selectionFrom(TOOLS, ["read", "bash"], deltas(["codemode"], ["bash"])),
			["read", "codemode"],
		);
	});

	void it("ignores a saved name for a tool that no longer exists", () => {
		assert.deepEqual(selectionFrom(TOOLS, ["read"], deltas(["gone"], ["also-gone"])), ["read"]);
	});

	void it("never activates a hidden tool", () => {
		assert.deepEqual(selectionFrom(TOOLS, [], deltas(["secret"])), []);
	});

	void it("drops a name that is both enabled and disabled, disabled winning", () => {
		assert.deepEqual(selectionFrom(TOOLS, [], deltas(["read"], ["read"])), []);
	});
});

void describe("toggleDelta", () => {
	void it("records an off flip and forgets an earlier on flip", () => {
		const next = toggleDelta(deltas(["bash"]), "bash", false);
		assert.deepEqual([...next.enabled], []);
		assert.deepEqual([...next.disabled], ["bash"]);
	});

	void it("records an on flip and forgets an earlier off flip", () => {
		const next = toggleDelta(deltas([], ["powershell"]), "powershell", true);
		assert.deepEqual([...next.enabled], ["powershell"]);
		assert.deepEqual([...next.disabled], []);
	});

	void it("does not mutate the input", () => {
		const start = deltas([], ["bash"]);
		toggleDelta(start, "read", false);
		assert.deepEqual([...start.disabled], ["bash"]);
		assert.deepEqual([...start.enabled], []);
	});

	void it("is idempotent", () => {
		const off = deltas([], ["bash"]);
		assert.deepEqual([...toggleDelta(off, "bash", false).disabled], ["bash"]);
		assert.deepEqual([...toggleDelta(off, "read", true).enabled], ["read"]);
	});
});

void describe("disabledNames", () => {
	void it("reports what a selection leaves out", () => {
		assert.deepEqual([...disabledNames(TOOLS, ["read", "bash"])], ["codemode", "powershell"]);
	});

	void it("reports nothing when everything is selected", () => {
		assert.deepEqual([...disabledNames(TOOLS, ["read", "bash", "codemode", "powershell"])], []);
	});
});

void describe("savedDeltas", () => {
	void it("returns undefined when the branch has no entry of ours", () => {
		assert.equal(savedDeltas([]), undefined);
		assert.equal(savedDeltas([{ type: "message", role: "user" }]), undefined);
		assert.equal(savedDeltas([{ type: "custom", customType: "other", data: { disabled: ["x"] } }]), undefined);
	});

	void it("reads both lists from the last entry on the branch", () => {
		const entries = [
			{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["bash"] } },
			{ type: "custom", customType: ENTRY_TYPE, data: { enabled: ["bash"], disabled: ["read"] } },
		];
		const saved = savedDeltas(entries);
		assert.deepEqual([...(saved?.enabled ?? [])], ["bash"]);
		assert.deepEqual([...(saved?.disabled ?? [])], ["read"]);
	});

	void it("keeps an empty pair distinct from no entry", () => {
		const entries = [{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: [] } }];
		assert.deepEqual(savedDeltas(entries), { enabled: new Set(), disabled: new Set() });
	});

	void it("ignores a malformed payload instead of trusting it", () => {
		const entries = [
			{ type: "custom", customType: ENTRY_TYPE, data: { enabled: [], disabled: ["read"] } },
			{ type: "custom", customType: ENTRY_TYPE, data: { disabled: "read" } },
			{ type: "custom", customType: ENTRY_TYPE, data: null },
			{ type: "custom", customType: ENTRY_TYPE },
			null,
		];
		assert.deepEqual([...(savedDeltas(entries)?.disabled ?? [])], ["read"]);
	});

	void it("keeps only string names", () => {
		const entries = [
			{ type: "custom", customType: ENTRY_TYPE, data: { enabled: ["read", 7], disabled: [null] } },
		];
		const saved = savedDeltas(entries);
		assert.deepEqual([...(saved?.enabled ?? [])], ["read"]);
		assert.deepEqual([...(saved?.disabled ?? [])], []);
	});

	void it("treats an entry with only a disabled list as no deltas to enable", () => {
		const entries = [{ type: "custom", customType: ENTRY_TYPE, data: { disabled: ["bash"] } }];
		assert.deepEqual([...(savedDeltas(entries)?.disabled ?? [])], ["bash"]);
		assert.deepEqual([...(savedDeltas(entries)?.enabled ?? [])], []);
	});

	void it("has a no-op default", () => {
		assert.deepEqual([...NO_DELTAS.enabled], []);
		assert.deepEqual([...NO_DELTAS.disabled], []);
	});
});

void describe("settingsItems", () => {
	void it("marks each tool with its state", () => {
		assert.deepEqual(settingsItems(TOOLS, ["read", "bash", "codemode"]), [
			{ id: "read", label: "read", currentValue: "enabled", values: ["enabled", "disabled"] },
			{ id: "bash", label: "bash", currentValue: "enabled", values: ["enabled", "disabled"] },
			{ id: "codemode", label: "codemode", currentValue: "enabled", values: ["enabled", "disabled"] },
			{ id: "powershell", label: "powershell", currentValue: "disabled", values: ["enabled", "disabled"] },
		]);
	});
});
