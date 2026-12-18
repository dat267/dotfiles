/**
 * opendesign/catalog.ts: single model-construction seam.
 *
 * CATALOG holds compact records (only the fields that vary between models);
 * buildModels() fills the invariants (provider, api, baseUrl, compat, input).
 * This static catalog is the only source of models: pi starts with
 * allowNetwork=false, so a fetchModels overlay would restore stale entries
 * from the models store (see index.ts). Regenerate with
 * `tools/pi_provider_catalog.py opendesign`, never by hand.
 *
 * Data: OpenDesign's public /api/v1/public/model-prices response for the
 * served ids, rates and long-context pricing, and models.dev for limits,
 * vision flags and effort levels. Display names stay curated. Models are
 * plan-gated on the account, so there is no exclusion list: an unentitled
 * model returns an error from the API instead of being hidden here.
 * Claude models are served over anthropic-messages at the API origin;
 * every other model goes over openai-completions at /v1.
 */

import type { Api, Model } from "@earendil-works/pi-ai";

export const API_OPENAI: Api = "openai-completions";
export const API_ANTHROPIC: Api = "anthropic-messages";
export const PROVIDER_ID = "opendesign";
/** OpenAI-compatible endpoint from the cloud console. */
export const BASE_URL = "https://amr-link.open-design.ai/v1";
/** Anthropic Messages endpoint: the link origin without the /v1 suffix. */
export const ANTHROPIC_BASE_URL = "https://amr-link.open-design.ai";

type Effort = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/** Compact per-model record: only what varies between models. */
interface CompactEntry {
	id: string;
	name: string;
	reasoning: boolean;
	/** Effort levels the model accepts; absent means it picks its own depth. */
	efforts?: Effort[];
	/** Model accepts image input (models.dev modalities). */
	vision?: boolean;
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	contextWindow: number;
	maxTokens: number;
}

const COMPAT_OPENAI_REASONING = {
	supportsStore: false,
	supportsDeveloperRole: false,
	supportsReasoningEffort: true,
	maxTokensField: "max_tokens" as const,
};

const COMPAT_OPENAI_PLAIN = {
	supportsStore: false,
	supportsDeveloperRole: false,
	supportsReasoningEffort: false,
	maxTokensField: "max_tokens" as const,
};

const COMPAT_ANTHROPIC_BASE = {
	supportsEagerToolInputStreaming: false,
	supportsLongCacheRetention: false,
	supportsCacheControlOnTools: false,
	supportsToolReferences: false,
	forceAdaptiveThinking: true,
};

const COMPAT_ANTHROPIC_PLAIN = {
	supportsEagerToolInputStreaming: false,
	supportsLongCacheRetention: false,
	supportsCacheControlOnTools: false,
	supportsToolReferences: false,
};

const CATALOG: CompactEntry[] = [
	{
		id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "claude-fable-5", name: "Claude Fable 5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-fable-5.1", name: "Claude Fable 5.1", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-fable-5.2", name: "Claude Fable 5.2", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-haiku-5.5", name: "Claude Haiku 5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-4.8", name: "Claude Opus 4.8", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-5", name: "Claude Opus 5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-5.5", name: "Claude Opus 5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-sonnet-5", name: "Claude Sonnet 5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-sonnet-5.5", name: "Claude Sonnet 5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "deepseek-v4-flash", name: "DeepSeek V4 Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.44, output: 1.32, cacheRead: 0.014, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 393_216,
	},
	{
		id: "deepseek-v4-flash-vision-exp", name: "DeepSeek V4 Flash Vision Exp", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.44, output: 1.32, cacheRead: 0.014, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 393_216,
	},
	{
		id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", reasoning: true,
		efforts: ["low", "high", "max"],
		cost: { input: 1.32, output: 3.96, cacheRead: 0.044, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 393_216,
	},
	{
		id: "deepseek-v4.1-flash-1214", name: "DeepSeek V4.1 Flash 1214", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 393_216,
	},
	{
		id: "deepseek-v4.1-flash-eco", name: "DeepSeek V4.1 Flash Eco", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek-v4.1-flash-eco-1214", name: "DeepSeek V4.1 Flash Eco 1214", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "gemini-3.7-flash", name: "Gemini 3.7 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 0.083333333333 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 0.083333333333 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "gemini-4-argon", name: "Gemini 4 Argon", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 32_768,
	},
	{
		id: "gemini-4-carbon", name: "Gemini 4 Carbon", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 32_768,
	},
	{
		id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 1.5, output: 7.5, cacheRead: 0.075, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "gemini-4-neon", name: "Gemini 4 Neon", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 3, output: 15, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "glm-5.2", name: "GLM-5.2", reasoning: true,
		efforts: ["high", "max"],
		cost: { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "glm-5.3-flash", name: "GLM-5.3-Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.075, output: 0.25, cacheRead: 0.015, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "glm-5.3-flashx", name: "GLM-5.3 Flash-X", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.37, output: 1.25, cacheRead: 0.075, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "glm-5.4", name: "GLM-5.4", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "gpt-5.6-luna", name: "GPT-5.6 Luna", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: 0.25 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-5.6-sol", name: "GPT-5.6 Sol", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 5, output: 30, cacheRead: 0.5, cacheWrite: 6.25 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-5.6-terra", name: "GPT-5.6 Terra", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 12, cacheRead: 0.2, cacheWrite: 2.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6-astra", name: "GPT-6 Astra", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6-luna", name: "GPT-6 Luna", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6-sol", name: "GPT-6 Sol", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.1-sol", name: "GPT-6.1 Sol", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.1-terra", name: "GPT-6.1 Terra", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 1, output: 5, cacheRead: 0.05, cacheWrite: 1.25 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.2-astra", name: "GPT-6.2 Astra", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.2-sol", name: "GPT-6.2 Sol", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.3-astra", name: "GPT-6.3 Astra", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "grok-4.5", name: "Grok 4.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500_000, maxTokens: 500_000,
	},
	{
		id: "grok-4.6", name: "Grok 4.6", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500_000, maxTokens: 500_000,
	},
	{
		id: "grok-4.7", name: "Grok 4.7", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500_000, maxTokens: 500_000,
	},
	{
		id: "hy4", name: "Hunyuan 4 Preview", reasoning: true, vision: true,
		efforts: ["high"],
		cost: { input: 0.834, output: 2.501, cacheRead: 0.042, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "hy4-flash", name: "Hunyuan 4 Flash", reasoning: true, vision: true,
		efforts: ["high"],
		cost: { input: 0.07, output: 0.281, cacheRead: 0.003, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "kimi-k2.7-code", name: "Kimi K2.7 Code", reasoning: true, vision: true,
		cost: { input: 0.95, output: 4, cacheRead: 0.19, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 262_144,
	},
	{
		id: "kimi-k3", name: "Kimi K3", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 1_048_576,
	},
	{
		id: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 1_048_576,
	},
	{
		id: "mimo-v2.6-flash", name: "MiMo V2.6 Flash", reasoning: true, vision: true,
		cost: { input: 0.14, output: 0.28, cacheRead: 0.0028, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "mimo-v2.6-pro", name: "MiMo V2.6 Pro", reasoning: true, vision: true,
		cost: { input: 0.435, output: 0.87, cacheRead: 0.0036, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "minimax-m3.1-flash", name: "MiniMax M3.1 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.15, output: 0.6, cacheRead: 0.015, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 524_288,
	},
	{
		id: "minimax-m4", name: "MiniMax M4", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.8, output: 3.1, cacheRead: 0.05, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 262_144,
	},
	{
		id: "muse-ember-1.0", name: "Muse Ember 1.0", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.1, output: 0.5, cacheRead: 0.004, cacheWrite: 0.125 },
		contextWindow: 1_048_576, maxTokens: 524_288,
	},
	{
		id: "muse-ember-1.1", name: "Muse Ember 1.1", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.1, output: 0.5, cacheRead: 0.004, cacheWrite: 0.125 },
		contextWindow: 1_048_576, maxTokens: 524_288,
	},
	{
		id: "muse-spark-1.3", name: "Muse Spark 1.3", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 1.25, output: 4.25, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "muse-wonder", name: "Muse Wonder", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "max"],
		cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "qwen3.7-max", name: "Qwen3.7 Max", reasoning: true,
		cost: { input: 2.5, output: 7.5, cacheRead: 0.5, cacheWrite: 3.125 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "qwen4-max", name: "Qwen4 Max", reasoning: true, vision: true,
		efforts: ["low", "high", "xhigh"],
		cost: { input: 1.5, output: 4.5, cacheRead: 0.075, cacheWrite: 1.875 },
		contextWindow: 1_000_000, maxTokens: 262_144,
	},
];

function thinkingLevelMap(efforts: readonly Effort[]): Model<Api>["thinkingLevelMap"] {
	const level = (name: Effort) => (efforts.includes(name) ? name : null);
	return {
		off: null,
		minimal: level("minimal"),
		low: level("low"),
		medium: level("medium"),
		high: level("high"),
		xhigh: level("xhigh"),
		max: level("max"),
	};
}

function apiForId(id: string): Api {
	return id.startsWith("claude-") ? API_ANTHROPIC : API_OPENAI;
}

function baseUrlFor(api: Api): string {
	return api === API_ANTHROPIC ? ANTHROPIC_BASE_URL : BASE_URL;
}

/** Construction seam for one catalog entry (exported for the routing test). */
export function toModel(entry: CompactEntry): Model<Api> {
	const api = apiForId(entry.id);
	const compat = api === API_ANTHROPIC
		? (entry.reasoning ? COMPAT_ANTHROPIC_BASE : COMPAT_ANTHROPIC_PLAIN)
		: (entry.reasoning ? COMPAT_OPENAI_REASONING : COMPAT_OPENAI_PLAIN);
	return {
		id: entry.id,
		name: entry.name,
		api,
		provider: PROVIDER_ID,
		baseUrl: baseUrlFor(api),
		reasoning: entry.reasoning,
		...(entry.reasoning ? { thinkingLevelMap: thinkingLevelMap(entry.efforts ?? []) } : {}),
		input: entry.vision ? ["text", "image"] : ["text"],
		cost: entry.cost,
		contextWindow: entry.contextWindow,
		maxTokens: entry.maxTokens,
		compat,
	} as Model<Api>;
}

/** The static seed catalog. */
export function buildModels(): Model<Api>[] {
	return CATALOG.map(toModel);
}

