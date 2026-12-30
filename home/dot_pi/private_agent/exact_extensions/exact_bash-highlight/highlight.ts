/**
 * bash-highlight/highlight.ts — format the bash tool call header with syntax
 * highlighting on the command.
 */

export interface BashCallTheme {
	fg(color: string, text: string): string;
	bold(text: string): string;
}

export type HighlightFn = (code: string, lang: string) => string[];

export interface BashCallArgs {
	command?: unknown;
	timeout?: unknown;
}

export function formatBashCall(
	args: BashCallArgs | null | undefined,
	theme: BashCallTheme,
	highlight: HighlightFn,
): string {
	const value = args?.command;
	const command = typeof value === "string" ? value : value == null ? "" : null;
	const prompt = theme.fg("toolTitle", theme.bold("$"));

	let display: string;
	if (command === null) {
		display = theme.fg("error", "[invalid arg]");
	} else if (!command) {
		display = theme.fg("toolOutput", "...");
	} else {
		display = highlight(command, "bash").join("\n");
	}

	const timeout = args?.timeout;
	const timeoutSuffix = timeout ? theme.fg("muted", ` (timeout ${String(timeout)}s)`) : "";
	return `${prompt} ${display}${timeoutSuffix}`;
}
