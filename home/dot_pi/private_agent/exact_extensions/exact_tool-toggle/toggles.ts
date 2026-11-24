/**
 * Tool-toggle state: which tools the model may call, and how it is remembered.
 *
 * Pure functions only, so the branch and toggle semantics are testable without
 * a terminal. index.ts wires them to pi.
 */

/** The custom entry an apply of the dialog writes. */
export const ENTRY_TYPE = "tool-toggle";

export interface ToolLike {
	name: string;
	exposure?: string;
}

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

/**
 * The names to activate: every toggleable tool minus the disabled ones.
 *
 * The disabled set is stored rather than the enabled set on purpose. A tool
 * added by a later release or a newly installed extension is then active by
 * default instead of silently off because it was missing when the set was
 * written.
 */
export function activeNames(tools: readonly ToolLike[], disabled: Iterable<string>): string[] {
	const off = new Set(disabled);
	return toggleableTools(tools)
		.map((tool) => tool.name)
		.filter((name) => !off.has(name));
}

/** The disabled set after flipping `name` to `enabled`. */
export function withToggle(
	disabled: ReadonlySet<string>,
	name: string,
	enabled: boolean,
): Set<string> {
	const next = new Set(disabled);
	if (enabled) next.delete(name);
	else next.add(name);
	return next;
}

/**
 * The disabled set from the most recent entry on this branch, if any.
 *
 * Branch-relative, so navigating the session tree restores what that point in
 * history had. Entries with a malformed payload are ignored rather than
 * trusted; a foreign customType is not ours to read.
 */
export function savedDisabled(entries: readonly unknown[]): string[] | undefined {
	let saved: string[] | undefined;
	for (const entry of entries) {
		if (entry === null || typeof entry !== "object") continue;
		const candidate = entry as { type?: unknown; customType?: unknown; data?: unknown };
		if (candidate.type !== "custom" || candidate.customType !== ENTRY_TYPE) continue;
		const data = candidate.data as { disabled?: unknown } | undefined;
		if (!data || !Array.isArray(data.disabled)) continue;
		saved = data.disabled.filter((name): name is string => typeof name === "string");
	}
	return saved;
}

/** The items the dialog shows for `tools`, given the current disabled set. */
export function settingsItems(
	tools: readonly ToolLike[],
	disabled: ReadonlySet<string>,
): Array<{ id: string; label: string; currentValue: string; values: string[] }> {
	return toggleableTools(tools).map((tool) => ({
		id: tool.name,
		label: tool.name,
		currentValue: disabled.has(tool.name) ? "disabled" : "enabled",
		values: ["enabled", "disabled"],
	}));
}
