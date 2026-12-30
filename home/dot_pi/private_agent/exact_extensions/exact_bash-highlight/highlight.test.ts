/**
 * Tests for bash-highlight/highlight.ts — formatting the bash tool call header.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { formatBashCall, type BashCallTheme, type HighlightFn } from "./highlight.ts";

const theme: BashCallTheme = {
	fg: (color, text) => `<${color}>${text}</${color}>`,
	bold: (text) => `<b>${text}</b>`,
};

const highlight: HighlightFn = (code, lang) =>
	code.split("\n").map((line) => `<${lang}>${line}</${lang}>`);

void describe("formatBashCall", () => {
	void it("highlights the command and keeps the timeout suffix", () => {
		assert.equal(
			formatBashCall({ command: "echo hi", timeout: 10 }, theme, highlight),
			"<toolTitle><b>$</b></toolTitle> <bash>echo hi</bash><muted> (timeout 10s)</muted>",
		);
	});

	void it("highlights each line of a multiline command", () => {
		assert.equal(
			formatBashCall({ command: "echo a\necho b" }, theme, highlight),
			"<toolTitle><b>$</b></toolTitle> <bash>echo a</bash>\n<bash>echo b</bash>",
		);
	});

	void it("shows an ellipsis when the command is missing or empty", () => {
		const expected = "<toolTitle><b>$</b></toolTitle> <toolOutput>...</toolOutput>";
		assert.equal(formatBashCall({}, theme, highlight), expected);
		assert.equal(formatBashCall({ command: "" }, theme, highlight), expected);
		assert.equal(formatBashCall(undefined, theme, highlight), expected);
	});

	void it("shows an invalid-arg marker for a non-string command", () => {
		assert.equal(
			formatBashCall({ command: 42 }, theme, highlight),
			"<toolTitle><b>$</b></toolTitle> <error>[invalid arg]</error>",
		);
	});
});
