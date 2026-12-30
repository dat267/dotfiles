/**
 * shell-highlight/highlight.ts — format shell tool call headers with syntax
 * highlighting on the command.
 */

export interface ShellCallTheme {
	fg(color: string, text: string): string;
	bold(text: string): string;
}

export type HighlightFn = (code: string, lang: string) => string[];

export interface ShellCallArgs {
	command?: unknown;
	timeout?: unknown;
}

export interface ShellSpec {
	prompt: string;
	language: string;
}

export function formatShellCall(
	args: ShellCallArgs | null | undefined,
	theme: ShellCallTheme,
	highlight: HighlightFn,
	shell: ShellSpec,
): string {
	const value = args?.command;
	const command = typeof value === "string" ? value : value == null ? "" : null;
	const prompt = theme.fg("toolTitle", theme.bold(shell.prompt));

	let display: string;
	if (command === null) {
		display = theme.fg("error", "[invalid arg]");
	} else if (!command) {
		display = theme.fg("toolOutput", "...");
	} else {
		display = highlight(command, shell.language).join("\n");
	}

	const timeout = args?.timeout;
	const timeoutSuffix = timeout ? theme.fg("muted", ` (timeout ${String(timeout)}s)`) : "";
	return `${prompt} ${display}${timeoutSuffix}`;
}
