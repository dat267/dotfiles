/**
 * Tests for shell-highlight/highlight.ts — formatting shell tool call headers.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { formatShellCall, type ShellCallTheme, type HighlightFn } from "./highlight.ts";

const theme: ShellCallTheme = {
	fg: (color, text) => `<${color}>${text}</${color}>`,
	bold: (text) => `<b>${text}</b>`,
};

const highlight: HighlightFn = (code, lang) =>
	code.split("\n").map((line) => `<${lang}>${line}</${lang}>`);

const bash = { prompt: "$", language: "bash" };
const powershell = { prompt: "PS>", language: "powershell" };

void describe("formatShellCall", () => {
	void it("highlights bash commands and keeps the timeout suffix", () => {
		assert.equal(
			formatShellCall({ command: "echo hi", timeout: 10 }, theme, highlight, bash),
			"<toolTitle><b>$</b></toolTitle> <bash>echo hi</bash><muted> (timeout 10s)</muted>",
		);
	});

	void it("highlights powershell commands with its prompt and language", () => {
		assert.equal(
			formatShellCall({ command: "Get-ChildItem" }, theme, highlight, powershell),
			"<toolTitle><b>PS></b></toolTitle> <powershell>Get-ChildItem</powershell>",
		);
	});

	void it("highlights each line of a multiline command", () => {
		assert.equal(
			formatShellCall({ command: "echo a\necho b" }, theme, highlight, bash),
			"<toolTitle><b>$</b></toolTitle> <bash>echo a</bash>\n<bash>echo b</bash>",
		);
	});

	void it("shows an ellipsis when the command is missing or empty", () => {
		const expected = "<toolTitle><b>$</b></toolTitle> <toolOutput>...</toolOutput>";
		assert.equal(formatShellCall({}, theme, highlight, bash), expected);
		assert.equal(formatShellCall({ command: "" }, theme, highlight, bash), expected);
		assert.equal(formatShellCall(undefined, theme, highlight, bash), expected);
	});

	void it("shows an invalid-arg marker for a non-string command", () => {
		assert.equal(
			formatShellCall({ command: 42 }, theme, highlight, bash),
			"<toolTitle><b>$</b></toolTitle> <error>[invalid arg]</error>",
		);
	});
});
