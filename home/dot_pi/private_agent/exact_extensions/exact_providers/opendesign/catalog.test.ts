/**
 * Tests for opendesign/catalog.ts: model construction seam.
 *
 * Expected values come from the public
 * https://amr-api.open-design.ai/api/v1/public/model-prices response (ids
 * and USD rates) and the matching models.dev entries (limits, vision,
 * efforts). Refresh with `tools/pi_provider_catalog.py opendesign`.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
	ANTHROPIC_BASE_URL,
	API_ANTHROPIC,
	API_OPENAI,
	BASE_URL,
	PROVIDER_ID,
	buildModels,
} from "./catalog.ts";

void describe("buildModels", () => {
	void it("exposes every publicly priced cloud model with the provider invariants", () => {
		const models = buildModels();
		assert.equal(models.length, 55);
		for (const m of models) {
			assert.equal(m.provider, PROVIDER_ID, m.id);
			assert.ok(m.id.length > 0);
			assert.ok(m.name.length > 0, m.id);
			assert.equal(m.input[0], "text", m.id);
			assert.ok(m.input.length === 1 || m.input[1] === "image", `${m.id}: ${m.input}`);
			assert.ok(m.maxTokens > 0 && m.maxTokens <= m.contextWindow, `${m.id} maxTokens`);
			for (const [field, value] of Object.entries(m.cost)) {
				if (typeof value !== "number") continue;
				assert.ok(value >= 0 && Number.isFinite(value), `${m.id} cost.${field}`);
			}
			if (m.id.startsWith("claude-")) {
				assert.equal(m.api, API_ANTHROPIC, m.id);
				assert.equal(m.baseUrl, ANTHROPIC_BASE_URL, m.id);
			} else {
				assert.equal(m.api, API_OPENAI, m.id);
				assert.equal(m.baseUrl, BASE_URL, m.id);
			}
		}
	});

	void it("carries OpenDesign public rates", () => {
		const deepseek = buildModels().find((m) => m.id === "deepseek-v4.1-flash")!;
		assert.deepEqual(deepseek.cost, { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 });

		const sonnet = buildModels().find((m) => m.id === "claude-sonnet-5.5")!;
		assert.deepEqual(sonnet.cost, { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 });

		const qwen = buildModels().find((m) => m.id === "qwen4-max")!;
		assert.deepEqual(qwen.cost, { input: 1.5, output: 4.5, cacheRead: 0.075, cacheWrite: 1.875 });
	});

	void it("carries published limits, vision, and effort levels", () => {
		const deepseek = buildModels().find((m) => m.id === "deepseek-v4.1-flash")!;
		assert.equal(deepseek.reasoning, true);
		assert.equal(deepseek.contextWindow, 1_000_000);
		assert.equal(deepseek.maxTokens, 384_000);
		assert.deepEqual(deepseek.input, ["text", "image"]);
		assert.deepEqual(deepseek.thinkingLevelMap, {
			off: null,
			minimal: null,
			low: "low",
			medium: null,
			high: "high",
			xhigh: null,
			max: "max",
		});

		const kimi = buildModels().find((m) => m.id === "kimi-k2.7-code")!;
		assert.equal(kimi.reasoning, true);
		assert.equal(kimi.contextWindow, 262_144);
		assert.equal(kimi.thinkingLevelMap?.low, null);

		const glm = buildModels().find((m) => m.id === "glm-5.3-flash")!;
		assert.deepEqual(glm.input, ["text", "image"]);
		assert.equal(glm.thinkingLevelMap?.high, "high");
	});

	void it("keeps the eco aliases in the catalog with their base model metadata", () => {
		const models = buildModels();
		const base = models.find((m) => m.id === "deepseek-v4.1-flash")!;
		const eco = models.find((m) => m.id === "deepseek-v4.1-flash-eco")!;
		assert.ok(eco, "deepseek-v4.1-flash-eco must be in the catalog");
		assert.equal(eco.contextWindow, base.contextWindow);
		assert.equal(eco.maxTokens, base.maxTokens);
		assert.deepEqual(eco.input, base.input);
	});
});
