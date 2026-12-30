/**
 * bash-highlight — syntax-highlight the command in bash tool call rows.
 *
 * Uses pi's tool renderer resolver so the built-in bash renderer keeps the
 * result slot and timer behavior; only the call header text is replaced.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { highlightCode } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { formatBashCall, type BashCallArgs, type HighlightFn } from "./highlight.ts";

export interface BashHighlightOptions {
	highlight?: HighlightFn;
}

export function registerBashHighlight(pi: ExtensionAPI, options: BashHighlightOptions = {}): void {
	const highlight = options.highlight ?? highlightCode;

	pi.registerToolRenderer((toolName, next) => {
		if (toolName !== "bash") return next();
		const base = next();
		if (!base?.renderCall) return base;

		return {
			...base,
			renderCall(args, theme, context) {
				const component = base.renderCall!(args, theme, context);
				if (component instanceof Text) {
					component.setText(formatBashCall(args as BashCallArgs, theme, highlight));
				}
				return component;
			},
		};
	});
}

export default function (pi: ExtensionAPI) {
	registerBashHighlight(pi);
}
