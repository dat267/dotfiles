/**
 * Tests for hyper/catalog.ts — model construction seam.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { API, PROVIDER_ID, BASE_URL, buildModels } from "./catalog.ts";

void describe("buildModels", () => {
	void it("every model carries the provider invariants", () => {
		const models = buildModels();
		assert.ok(models.length > 0);
		for (const m of models) {
			assert.equal(m.api, API);
			assert.equal(m.provider, PROVIDER_ID);
			assert.equal(m.baseUrl, BASE_URL);
			assert.ok(
				m.input[0] === "text" && (m.input.length === 1 || (m.input.length === 2 && m.input[1] === "image")),
				`invalid input modalities: ${m.input}`,
			);
		}
	});

	void it("reasoning models get a thinkingLevelMap from their efforts", () => {
		// Contract change 2026-09-17: the catalog is generated from the live
		// /v1/models API, which publishes effort levels for every curated model —
		// qwen3.8-flash included. No hyper model is non-reasoning any more.
		const flash = buildModels().find((m) => m.id === "qwen3.8-flash")!;
		assert.equal(flash.reasoning, true);
		assert.ok(flash.thinkingLevelMap, "qwen3.8-flash supports effort levels");
		assert.equal((flash.compat as { supportsReasoningEffort: boolean }).supportsReasoningEffort, true);

		const deepseek = buildModels().find((m) => m.id === "deepseek-v4-pro-0813")!;
		assert.equal(deepseek.reasoning, true);
		assert.ok(deepseek.thinkingLevelMap, "reasoning model missing thinkingLevelMap");
		assert.equal((deepseek.thinkingLevelMap as Record<string, unknown>).high, "high");
	});

	void it("costs and context windows survive the build", () => {
		const glm = buildModels().find((m) => m.id === "glm-5.3")!;
		assert.equal(glm.cost.input, 1.52432);
		assert.equal(glm.contextWindow, 1_000_000);

		const glmFlash = buildModels().find((m) => m.id === "glm-5.3-flash")!;
		assert.equal(glmFlash.reasoning, true);
		assert.equal(glmFlash.contextWindow, 1_048_576);
		assert.equal(glmFlash.maxTokens, 131_072);
		assert.deepEqual(glmFlash.cost, { input: 0.16332, output: 0.5444, cacheRead: 0.031575, cacheWrite: 0 });
		assert.deepEqual(glmFlash.input, ["text", "image"], "glm-5.3-flash is vision-capable");
	});

	void it("deepseek-v4.1-flash entry is present with correct pricing and vision", () => {
		const m = buildModels().find((m) => m.id === "deepseek-v4.1-flash-1017");
		assert.ok(m, "deepseek-v4.1-flash-1017 must be in the catalog");
		assert.equal(m.reasoning, true);
		assert.equal(m.contextWindow, 1_000_000);
		assert.equal(m.maxTokens, 262_144);
		assert.deepEqual(m.cost, { input: 0.33, output: 1.31, cacheRead: 0.03, cacheWrite: 0 });
		assert.deepEqual(m.input, ["text", "image"], "deepseek-v4.1-flash-1017 is vision-capable");
	});

	void it("efforts drive the thinking level map, low included", () => {
		const glmFlash = buildModels().find((m) => m.id === "glm-5.3-flash")!;
		const map = glmFlash.thinkingLevelMap as Record<string, unknown>;
		assert.equal(map.low, "low", "glm-5.3-flash lists low effort, so pi low must map");
		assert.equal(map.high, "high");
		assert.equal(map.max, "max");
		assert.equal(map.medium, null);

		// gpt-oss-120b is the one non-reasoning-effort model left: the API
		// publishes no effort levels for it, so pi keeps no level map.
		const oss = buildModels().find((m) => m.id === "gpt-oss-120b")!;
		assert.equal(oss.reasoning, true);
		assert.equal((oss.thinkingLevelMap as Record<string, unknown>).low, "low");
	});
});
