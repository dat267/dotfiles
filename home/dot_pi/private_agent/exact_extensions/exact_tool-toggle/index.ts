/**
 * tool-toggle — a /tools dialog that turns tools on and off inside the TUI.
 *
 * The active set is what pi declares to the model on the next request, so
 * toggling here changes what the model can call without editing settings or
 * restarting the session. The change is written to the session as a custom
 * entry, so resuming that session, or navigating back to that point in the
 * tree, brings it back.
 *
 * Only the user's own flips are stored, as deltas against pi's selection. A
 * tool pi leaves inactive, such as `powershell` off native Windows, therefore
 * stays off across a reopen, and a tool added by a later release keeps pi's
 * default instead of one recorded here.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { DynamicBorder, getSettingsListTheme } from "@earendil-works/pi-coding-agent";
import { Container, type SettingItem, SettingsList } from "@earendil-works/pi-tui";
import {
	type Deltas,
	ENTRY_TYPE,
	NO_DELTAS,
	savedDeltas,
	selectionFrom,
	settingsItems,
	toggleableTools,
	toggleDelta,
} from "./toggles.ts";

const MAX_VISIBLE = 15;

export function registerToolToggle(pi: ExtensionAPI): void {
	// Undefined means pi's own selection is authoritative: nothing saved on this
	// branch, so the defaultTools setting and pi's platform defaults decide.
	let deltas: Deltas | undefined;
	// pi's selection before this extension writes anything. Captured once,
	// because getActiveTools() reports our own output after that: re-reading it
	// would drop a tool this session turned off and keep a tool it turned on.
	let base: string[] | undefined;

	function baseSelection(): string[] {
		base ??= pi.getActiveTools();
		return base;
	}

	/** The selection in force right now. */
	function currentSelection(): string[] {
		return selectionFrom(pi.getAllTools(), baseSelection(), deltas ?? NO_DELTAS);
	}

	/** Push the current selection to pi, which declares it on the next request. */
	function apply(): void {
		pi.setActiveTools(currentSelection());
	}

	function persist(): void {
		const state = deltas ?? NO_DELTAS;
		pi.appendEntry(ENTRY_TYPE, {
			enabled: [...state.enabled].sort(),
			disabled: [...state.disabled].sort(),
		});
	}

	/**
	 * Adopt the branch's saved deltas. Returns false when the branch has none,
	 * in which case pi's own default selection is left untouched.
	 */
	function restore(ctx: ExtensionContext): boolean {
		const saved = savedDeltas(ctx.sessionManager.getBranch());
		if (saved === undefined) {
			if (deltas === undefined) return false;
			deltas = undefined;
			apply();
			return false;
		}
		deltas = saved;
		apply();
		return true;
	}

	pi.registerCommand("tools", {
		description: "Turn tools on and off",
		handler: async (_args, ctx) => {
			if (ctx.mode !== "tui") {
				ctx.ui.notify("/tools needs the interactive terminal UI.", "error");
				return;
			}

			const tools = toggleableTools(pi.getAllTools());
			if (tools.length === 0) {
				ctx.ui.notify("No tools to toggle.", "warning");
				return;
			}
			const shown = currentSelection();

			await ctx.ui.custom<void>((tui, theme, _keybindings, done) => {
				const items: SettingItem[] = settingsItems(tools, shown).map((item) => ({
					...item,
					description: describe(tools.find((tool) => tool.name === item.id)),
				}));

				const container = new Container();
				container.addChild({
					render: () => [
						theme.fg("accent", theme.bold("Tools")),
						theme.fg("dim", "Type to filter, Enter/Space toggles, Esc closes"),
						"",
					],
					invalidate: () => {},
				});

				const list = new SettingsList(
					items,
					Math.min(items.length + 2, MAX_VISIBLE),
					getSettingsListTheme(),
					(id, value) => {
						deltas = toggleDelta(deltas ?? NO_DELTAS, id, value === "enabled");
						apply();
						persist();
					},
					() => done(),
					// Typing filters the list (fuzzy, on the tool name). Without it a
					// session with many tools needed scrolling, and every keystroke but
					// a bound key fell through to the transcript.
					{ enableSearch: true },
				);
				// Rules above and below the list, as /settings draws them.
				container.addChild(new DynamicBorder((text) => theme.fg("border", text)));
				container.addChild(list);
				container.addChild(new DynamicBorder((text) => theme.fg("border", text)));

				return {
					// PageUp/PageDown page the list instead of the transcript.
					capturesViewportInput: list.capturesViewportInput,
					render: (width: number) => container.render(width),
					invalidate: () => container.invalidate(),
					handleInput: (data: string) => {
						list.handleInput(data);
						tui.requestRender();
					},
				};
			});
		},
	});

	// A resumed session, a fork, and tree navigation all replay entries; each
	// start or jump re-derives the selection from the branch it landed on.
	pi.on("session_start", async (_event, ctx) => {
		restore(ctx);
	});
	pi.on("session_tree", async (_event, ctx) => {
		restore(ctx);
	});
}

/** The dimmed line under a tool name: where it comes from and how it is reached. */
function describe(tool: { exposure?: string; sourceInfo?: { source?: string; path?: string } } | undefined): string | undefined {
	if (!tool) return undefined;
	const origin = tool.sourceInfo?.path?.startsWith("builtin:")
		? "built-in"
		: tool.sourceInfo?.source ?? "extension";
	const exposure = tool.exposure && tool.exposure !== "direct" ? tool.exposure : undefined;
	return exposure ? `${origin}, ${exposure}` : origin;
}

export default function (pi: ExtensionAPI) {
	registerToolToggle(pi);
}
