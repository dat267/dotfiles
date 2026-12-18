/**
 * Tests for opendesign/index.ts: provider registration seam.
 *
 * The provider exposes the static catalog only: no refreshModels, so pi
 * never overlays live model discovery or restores stale entries from the
 * models store over the generated catalog.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Provider } from "@earendil-works/pi-ai";
import { BASE_URL, PROVIDER_ID } from "./catalog.ts";
import { registerOpenDesign } from "./index.ts";

function captureProvider(): Provider {
	const registered: Provider[] = [];
	const fakePi = {
		registerProvider: (provider: Provider) => registered.push(provider),
	} as unknown as ExtensionAPI;
	registerOpenDesign(fakePi);
	assert.equal(registered.length, 1, "expected exactly one registerProvider call");
	return registered[0];
}

void describe("registerOpenDesign", () => {
	void it("registers the OpenDesign catalog with API-key auth", () => {
		const provider = captureProvider();
		assert.equal(provider.id, PROVIDER_ID);
		assert.equal(provider.name, "OpenDesign");
		assert.equal(provider.refreshModels, undefined, "provider must not overlay dynamic models");
		assert.ok(provider.auth.apiKey, "provider needs API-key auth");
		const gpt = provider.getModels().find((m) => m.id === "gpt-6.1-terra");
		assert.ok(gpt, "static catalog must contain gpt-6.1-terra");
		assert.equal(gpt.provider, PROVIDER_ID);
		assert.equal(gpt.baseUrl, BASE_URL);
	});
});
