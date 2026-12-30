/**
 * Smoke test for shell-highlight/index.ts — the tool renderer resolver through
 * the registration surface pi uses.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { Text } from "@earendil-works/pi-tui";
import { registerShellHighlight } from "./index.ts";
import { makeFakePi } from "../testlib/fake-pi.ts";

const theme = {
	fg: (color: string, text: string) => `<${color}>${text}</${color}>`,
	bold: (text: string) => `<b>${text}</b>`,
};

const highlight = (code: string, lang: string) => [`<${lang}>${code}</${lang}>`];

function setup() {
	const fake = makeFakePi();
	registerShellHighlight(fake.pi, { highlight });
	const resolver = fake.toolRenderers[0];
	assert.ok(resolver);
	return resolver;
}

function invoke(
	resolver: any,
	toolName: string,
	args: Record<string, unknown>,
	base: { renderCall: () => Text },
) {
	let baseCalls = 0;
	const renderers = resolver(toolName, () => ({
		renderCall: (_args: any, _t: any, _context: any) => {
			baseCalls++;
			return base.renderCall();
		},
	}));
	assert.ok(renderers?.renderCall);
	const component = renderers.renderCall(args, theme, { lastComponent: undefined, state: {} });
	return { baseCalls, component };
}

void describe("registerShellHighlight", () => {
	void it("wraps bash and powershell renderCall and leaves other tools alone", () => {
		const resolver = setup();
		const base = { renderCall: () => new Text("built-in", 0, 0) };
		const read = { renderCall: () => new Text("read", 0, 0) };
		assert.equal(resolver("read", () => read), read);

		const bash = invoke(resolver, "bash", { command: "echo hi" }, base);
		assert.equal(bash.baseCalls, 1);
		assert.ok(bash.component instanceof Text);
		assert.equal(
			bash.component.render(80)[0].trimEnd(),
			"<toolTitle><b>$</b></toolTitle> <bash>echo hi</bash>",
		);

		const ps = invoke(resolver, "powershell", { command: "Get-ChildItem" }, base);
		assert.equal(ps.baseCalls, 1);
		assert.ok(ps.component instanceof Text);
		assert.equal(
			ps.component.render(80)[0].trimEnd(),
			"<toolTitle><b>PS></b></toolTitle> <powershell>Get-ChildItem</powershell>",
		);
	});

	void it("leaves a shell tool without a base renderCall untouched", () => {
		const resolver = setup();
		const base = { renderResult: () => new Text("ok", 0, 0) };
		assert.equal(resolver("bash", () => base), base);
		assert.equal(resolver("powershell", () => base), base);
	});
});
