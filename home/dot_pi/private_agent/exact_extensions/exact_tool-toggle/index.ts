/**
 * tool-toggle — a /tools dialog that turns tools on and off inside the TUI.
 *
 * The active set is what pi declares to the model on the next request, so
 * toggling here changes what the model can call without editing settings or
 * restarting the session. The choice is written to the session as a custom
 * entry, so resuming that session, or navigating back to that point in the
 * tree, brings it back.
 *
 * What is stored is the *disabled* set: a tool that arrives with a later
 * release or a newly installed extension then starts enabled, instead of being
 * off because it was absent when the set was written. With no entry on the
 * branch, pi's own selection stands, including the defaultTools setting.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getSettingsListTheme } from "@earendil-works/pi-coding-agent";
import { Container, type SettingItem, SettingsList } from "@earendil-works/pi-tui";
import {
	activeNames,
	ENTRY_TYPE,
	savedDisabled,
	settingsItems,
	toggleableTools,
	withToggle,
} from "./toggles.ts";

const MAX_VISIBLE = 15;

export function registerToolToggle(pi: ExtensionAPI): void {
	let disabled = new Set<string>();

	/** Push the current selection to pi, which declares it on the next request. */
	function apply(): void {
		pi.setActiveTools(activeNames(pi.getAllTools(), disabled));
	}

	function persist(): void {
		pi.appendEntry(ENTRY_TYPE, { disabled: [...disabled].sort() });
	}

	/**
	 * Adopt the branch's saved selection. Returns false when the branch has
	 * none, in which case pi's own default selection is left untouched.
	 */
	function restore(ctx: ExtensionContext): boolean {
		const saved = savedDisabled(ctx.sessionManager.getBranch());
		if (saved === undefined) return false;
		disabled = new Set(saved);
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

			await ctx.ui.custom<void>((tui, theme, _keybindings, done) => {
				const items: SettingItem[] = settingsItems(tools, disabled).map((item) => ({
					...item,
					description: describe(tools.find((tool) => tool.name === item.id)),
				}));

				const container = new Container();
				container.addChild({
					render: () => [theme.fg("accent", theme.bold("Tools")), ""],
					invalidate: () => {},
				});

				const list = new SettingsList(
					items,
					Math.min(items.length + 2, MAX_VISIBLE),
					getSettingsListTheme(),
					(id, value) => {
						disabled = withToggle(disabled, id, value === "enabled");
						apply();
						persist();
					},
					() => done(),
				);
				container.addChild(list);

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
