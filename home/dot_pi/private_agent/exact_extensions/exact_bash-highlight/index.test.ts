/**
 * Smoke test for bash-highlight/index.ts — the tool renderer resolver through
 * the registration surface pi uses.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { Text } from "@earendil-works/pi-tui";
import { registerBashHighlight } from "./index.ts";
import { makeFakePi } from "../testlib/fake-pi.ts";

const theme = {
	fg: (color: string, text: string) => `<${color}>${text}</${color}>`,
	bold: (text: string) => `<b>${text}</b>`,
};

const highlight = (code: string, lang: string) => [`<${lang}>${code}</${lang}>`];

void describe("registerBashHighlight", () => {
	void it("wraps bash's renderCall and leaves other tools alone", () => {
		const fake = makeFakePi();
		registerBashHighlight(fake.pi, { highlight });
		const resolver = fake.toolRenderers[0];
		assert.ok(resolver);

		const base = { renderCall: () => new Text("built-in", 0, 0) };
		let baseCalls = 0;
		const bash = resolver("bash", () => ({
			renderCall: (_args: any, _t: any, _context: any) => {
				baseCalls++;
				return base.renderCall();
			},
		}));
		assert.ok(bash?.renderCall);
		assert.equal(resolver("read", () => base), base);

		const component = bash!.renderCall(
			{ command: "echo hi" },
			theme,
			{ lastComponent: undefined, state: {} },
		);
		assert.equal(baseCalls, 1);
		assert.ok(component instanceof Text);
		assert.equal(component.render(80)[0].trimEnd(), "<toolTitle><b>$</b></toolTitle> <bash>echo hi</bash>");
	});

	void it("leaves a tool without a base renderCall untouched", () => {
		const fake = makeFakePi();
		registerBashHighlight(fake.pi, { highlight });
		const resolver = fake.toolRenderers[0];
		const base = { renderResult: () => new Text("ok", 0, 0) };
		assert.equal(resolver("bash", () => base), base);
	});
});
