/**
 * shell-highlight — syntax-highlight the command in bash and powershell tool
 * call rows.
 *
 * Uses pi's tool renderer resolver so the built-in renderers keep the result
 * slot and timer behavior; only the call header text is replaced.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { highlightCode } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { formatShellCall, type HighlightFn, type ShellCallArgs, type ShellSpec } from "./highlight.ts";

const SHELLS: Record<string, ShellSpec> = {
	bash: { prompt: "$", language: "bash" },
	powershell: { prompt: "PS>", language: "powershell" },
};

export interface ShellHighlightOptions {
	highlight?: HighlightFn;
}

export function registerShellHighlight(pi: ExtensionAPI, options: ShellHighlightOptions = {}): void {
	const highlight = options.highlight ?? highlightCode;

	pi.registerToolRenderer((toolName, next) => {
		const shell = SHELLS[toolName];
		if (!shell) return next();
		const base = next();
		if (!base?.renderCall) return base;

		return {
			...base,
			renderCall(args, theme, context) {
				const component = base.renderCall!(args, theme, context);
				if (component instanceof Text) {
					component.setText(formatShellCall(args as ShellCallArgs, theme, highlight, shell));
				}
				return component;
			},
		};
	});
}

export default function (pi: ExtensionAPI) {
	registerShellHighlight(pi);
}
