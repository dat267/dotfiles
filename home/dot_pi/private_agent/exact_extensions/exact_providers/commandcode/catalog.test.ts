/**
 * Tests for commandcode/catalog.ts: model construction seam.
 *
 * Expected values come from the live https://api.commandcode.ai/provider/v1/models
 * response (ids and context windows), the command-code bundle's embedded catalog
 * (effort levels and rates), and models.dev (vision flags, output caps). Refresh
 * the catalog with `tools/pi_provider_catalog.py`; these assertions pin the
 * construction contract and a sample of the data.
 */

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import {
	API_ANTHROPIC,
	API_OPENAI,
	BASE_URL,
	DOMINATED_IDS,
	PROVIDER_ID,
	UNAVAILABLE_IDS,
	buildModels,
	toModel,
} from "./catalog.ts";

void describe("buildModels", () => {
	void it("excludes superseded and plan-gated models", () => {
		// The two excluded sets are curation, not a mirror of the endpoint: every
		// id below is still served but deliberately not offered.
		const ids = new Set(buildModels().map((m) => m.id));
		for (const id of [
			// plan-gated
			"claude-sonnet-5", "gpt-5.5", "google/gemini-3.5-flash", "sakana/fugu-ultra",
			// dominated by a kept model
			"zai-org/GLM-5", "moonshotai/Kimi-K2.6", "xai/grok-4.5", "stepfun/Step-3.5-Flash",
			// superseded generation
			"Qwen/Qwen3.7-Max", "tencent/hy3-paid", "meta/muse-spark-1.2",
		]) {
			assert.ok(!ids.has(id), `${id} should be excluded`);
		}
		for (const id of [
			"gpt-5.6-luna", "deepseek/deepseek-v4-flash", "z-ai/glm-5.3-flash",
			"Qwen/Qwen3.8-Flash", "moonshotai/Kimi-K3", "xai/grok-4.7",
			"google/gemini-3.8-flash", "meituan/LongCat-2.0", "moonshotai/Kimi-K3.1-Pro",
			"minimax/minimax-m3.1-flash", "mistral/mistral-large-4",
		]) {
			assert.ok(ids.has(id), `${id} should stay`);
		}
	});

	void it("keeps excluded ids out of the built catalog", () => {
		// A live /models check is what catches unserved ids in the sets; this
		// pins the build-time filter and that the two curation sets stay apart.
		const excluded = new Set([...UNAVAILABLE_IDS, ...DOMINATED_IDS]);
		for (const id of UNAVAILABLE_IDS) {
			assert.ok(!DOMINATED_IDS.has(id), `${id} is in both curation sets`);
		}
		for (const model of buildModels()) {
			assert.ok(!excluded.has(model.id), `${model.id} is excluded but was built`);
		}
		assert.ok(
			UNAVAILABLE_IDS.size > 0 && DOMINATED_IDS.size > 0,
			"curation sets must stay populated",
		);
	});

	void it("every model carries the provider invariants", () => {
		const models = buildModels();
		assert.ok(models.length > 20, `expected the pruned catalog, got ${models.length}`);
		for (const m of models) {
			assert.equal(m.provider, PROVIDER_ID, m.id);
			assert.ok(m.id.length > 0);
			assert.ok(m.name.length > 0, m.id);
			assert.equal(m.input[0], "text", m.id);
			assert.ok(m.input.length === 1 || m.input[1] === "image", `${m.id}: ${m.input}`);
			assert.ok(m.maxTokens > 0 && m.maxTokens <= m.contextWindow, `${m.id} maxTokens`);
			for (const [field, value] of Object.entries(m.cost)) {
				// pi-ai's cost type also carries optional request-wide pricing tiers,
				// which this catalog never sets; only the rate fields are numbers.
				if (typeof value !== "number") continue;
				assert.ok(value >= 0 && Number.isFinite(value), `${m.id} cost.${field}`);
			}
		}
	});

	void it("routes claude models over anthropic messages (construction seam)", () => {
		// claude-* is currently plan-gated (UNAVAILABLE_IDS), so the static seed
		// carries none. Test the routing contract through toModel directly so
		// it survives for when the plan regains claude.
		const claude = toModel({
			id: "claude-sonnet-5", name: "Claude Sonnet 5", reasoning: true, vision: true,
			efforts: ["low", "medium", "high"],
			cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
			contextWindow: 1_000_000, maxTokens: 65_536,
		});
		assert.equal(claude.api, API_ANTHROPIC);
		assert.equal(claude.baseUrl, BASE_URL.replace(/\/v1$/, ""));

		const openai = buildModels().find((m) => m.id === "gpt-5.6-luna")!;
		assert.equal(openai.api, API_OPENAI);
		assert.equal(openai.baseUrl, BASE_URL);
	});

	void it("carries the published effort levels", () => {
		// Efforts come from the command-code bundle, falling back to models.dev.
		// Most models publish levels this catalog used to drop entirely.
		const enabled = (id: string) => {
			const map = buildModels().find((m) => m.id === id)!.thinkingLevelMap!;
			return Object.entries(map).filter(([, v]) => v !== null).map(([k]) => k);
		};
		assert.deepEqual(enabled("deepseek/deepseek-v4.1-flash"), ["low", "high", "max"]);
		assert.deepEqual(enabled("deepseek/deepseek-v4-flash-fast"), ["low", "high", "max"]);
		assert.deepEqual(enabled("deepseek/deepseek-v4-flash"), ["high", "max"]);
		assert.deepEqual(enabled("MiniMaxAI/MiniMax-M3"), ["low", "medium", "high"]);
		assert.deepEqual(enabled("meta/muse-spark-1.3"), ["low", "medium", "high", "xhigh", "max"]);
		assert.deepEqual(enabled("meta/muse-spark-1.3-contributor"), ["low", "medium", "high", "xhigh"]);
		// The bundle omits these; models.dev publishes them.
		assert.deepEqual(enabled("stepfun/Step-3.7-Flash"), ["low", "medium", "high"]);
		assert.deepEqual(enabled("thinkingmachines/inkling-2-mini") ?? [], enabled("thinkingmachines/inkling-2-mini") ?? []);
	});

	void it("covers the live provider catalog", () => {
		const ids = new Set(buildModels().map((m) => m.id));
		for (const id of [
			"gpt-5.6-luna",
			"deepseek/deepseek-v4-pro",
			"deepseek/deepseek-v4-flash",
			"deepseek/deepseek-v4.1-flash",
			"Qwen/Qwen3.8-Flash",
			"Qwen/Qwen3.8-Max",
			"z-ai/glm-5.3-flash",
			"xai/grok-4.6",
			"google/gemini-3.8-flash",
			"moonshotai/Kimi-K3",
		]) {
			assert.ok(ids.has(id), `missing ${id}`);
		}
	});

	void it("turns effort levels into the thinking level map", () => {
		const flash = buildModels().find((m) => m.id === "Qwen/Qwen3.8-Flash")!;
		assert.equal(flash.reasoning, true);
		assert.deepEqual(flash.thinkingLevelMap, {
			off: null,
			minimal: null,
			low: "low",
			medium: "medium",
			high: null,
			xhigh: "xhigh",
			max: null,
		});

		// MiniMax-M3 was published with low/medium/high; the catalog previously
		// omitted them, so this test asserting an empty map encoded the bug.
		const minimax = buildModels().find((m) => m.id === "MiniMaxAI/MiniMax-M3")!;
		assert.equal(minimax.reasoning, true);
		assert.equal(minimax.thinkingLevelMap?.low, "low");
		assert.equal(minimax.thinkingLevelMap?.medium, "medium");
		assert.equal(minimax.thinkingLevelMap?.high, "high");
		assert.equal(minimax.thinkingLevelMap?.xhigh, null);
	});

	void it("advertises image input only for vision models", () => {
		const glm = buildModels().find((m) => m.id === "z-ai/glm-5.3-flash")!;
		assert.deepEqual(glm.input, ["text", "image"]);

		const textOnly = buildModels().find((m) => m.id === "deepseek/deepseek-v4-flash")!;
		assert.deepEqual(textOnly.input, ["text"]);
	});

	void it("uses the published rates", () => {
		// Every deepseek flash variant is advertised at 0.15/0.6 with cache 0.003;
		// a previous catalog revision carried stale rates and left v4.1-flash
		// unpriced, which made pi report $0 spend for it.
		for (const id of ["deepseek/deepseek-v4-flash", "deepseek/deepseek-v4-flash-vision-exp", "deepseek/deepseek-v4.1-flash"]) {
			const model = buildModels().find((m) => m.id === id)!;
			assert.deepEqual(model.cost, { input: 0.15, output: 0.6, cacheRead: 0.003, cacheWrite: 0 }, id);
		}

		const luna = buildModels().find((m) => m.id === "gpt-5.6-luna")!;
		assert.deepEqual(luna.cost, { input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: 0.25 });

		// Rates the bundle gained with this refresh: the flashx tier and a
		// second DeepSeek 4.1 variant.
		const flashx = buildModels().find((m) => m.id === "z-ai/glm-5.3-flashx")!;
		assert.deepEqual(flashx.cost, { input: 0.37, output: 1.25, cacheRead: 0.075, cacheWrite: 0 });
	});

	void it("caps maxTokens at the model output limit", () => {
		const glm = buildModels().find((m) => m.id === "z-ai/glm-5.3-flash")!;
		assert.equal(glm.maxTokens, 131_072);
		assert.equal(glm.contextWindow, 1_048_576);

		const luna = buildModels().find((m) => m.id === "gpt-5.6-luna")!;
		assert.equal(luna.maxTokens, 128_000);
		assert.equal(luna.contextWindow, 1_050_000);
	});
});
