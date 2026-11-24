/**
 * Tool-toggle state: which tools the model may call, and how it is remembered.
 *
 * What is stored is a pair of deltas against pi's own selection, not a whole
 * set. That matters because pi leaves some registered tools inactive for a
 * reason: `powershell` is offered only on native Windows, and `codemode` and
 * `tool_search` start inactive. A full set written on one machine would turn
 * those on when the session is reopened on another, and would switch off a
 * tool added by a later release.
 *
 * Pure functions only, so the branch and toggle semantics are testable without
 * a terminal. index.ts wires them to pi.
 */

/** The custom entry the dialog writes. */
export const ENTRY_TYPE = "tool-toggle";

export interface ToolLike {
	name: string;
	exposure?: string;
}

/** Names the user turned on or off, relative to pi's selection. */
export interface Deltas {
	enabled: Set<string>;
	disabled: Set<string>;
}

export const NO_DELTAS: Deltas = { enabled: new Set(), disabled: new Set() };

/**
 * The tools the dialog can offer.
 *
 * A hidden tool is registered but unreachable: setActiveTools ignores it, so
 * offering it would be a lie. Every other exposure becomes declarable once
 * active, so it is worth toggling.
 */
export function toggleableTools<T extends ToolLike>(tools: readonly T[]): T[] {
	return tools.filter((tool) => tool.exposure !== "hidden");
}

/** The tools to activate: pi's selection with the user's deltas applied. */
export function selectionFrom(
	tools: readonly ToolLike[],
	base: Iterable<string>,
	deltas: Deltas = NO_DELTAS,
): string[] {
	const selected = new Set(base);
	for (const name of deltas.enabled) selected.add(name);
	for (const name of deltas.disabled) selected.delete(name);
	return toggleableTools(tools)
		.map((tool) => tool.name)
		.filter((name) => selected.has(name));
}

/** The deltas after setting `name` to on or off; the input is not mutated. */
export function toggleDelta(deltas: Deltas, name: string, on: boolean): Deltas {
	const enabled = new Set(deltas.enabled);
	const disabled = new Set(deltas.disabled);
	(enabled.delete(name), disabled.delete(name));
	if (on) enabled.add(name);
	else disabled.add(name);
	return { enabled, disabled };
}

/** The names a given selection leaves out, for rendering the dialog. */
export function disabledNames(tools: readonly ToolLike[], selection: Iterable<string>): Set<string> {
	const on = new Set(selection);
	return new Set(toggleableTools(tools).map((tool) => tool.name).filter((name) => !on.has(name)));
}

/**
 * The deltas from the most recent entry on this branch, if any.
 *
 * Branch-relative, so navigating the session tree restores what that point in
 * history had. A malformed payload is ignored rather than trusted, and an
 * entry from before both lists existed counts as no entry.
 */
export function savedDeltas(entries: readonly unknown[]): Deltas | undefined {
	let saved: Deltas | undefined;
	for (const entry of entries) {
		if (entry === null || typeof entry !== "object") continue;
		const candidate = entry as { type?: unknown; customType?: unknown; data?: unknown };
		if (candidate.type !== "custom" || candidate.customType !== ENTRY_TYPE) continue;
		const data = candidate.data as { enabled?: unknown; disabled?: unknown } | undefined;
		if (!data) continue;
		const names = (value: unknown) =>
			Array.isArray(value) ? value.filter((name): name is string => typeof name === "string") : undefined;
		const enabled = names(data.enabled) ?? [];
		const disabled = names(data.disabled);
		if (disabled === undefined) continue;
		saved = { enabled: new Set(enabled), disabled: new Set(disabled) };
	}
	return saved;
}

/** The items the dialog shows, given the selection currently in force. */
export function settingsItems(
	tools: readonly ToolLike[],
	selection: Iterable<string>,
): Array<{ id: string; label: string; currentValue: string; values: string[] }> {
	const off = disabledNames(tools, selection);
	return toggleableTools(tools).map((tool) => ({
		id: tool.name,
		label: tool.name,
		currentValue: off.has(tool.name) ? "disabled" : "enabled",
		values: ["enabled", "disabled"],
	}));
}
