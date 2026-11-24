/**
 * commandcode/catalog.ts: single model-construction seam.
 *
 * CATALOG holds compact records (only the fields that vary between models);
 * buildModels() fills the invariants (provider, api, baseUrl, compat, input).
 * This static catalog is the only source of models: pi starts with
 * allowNetwork=false, so a fetchModels overlay would restore stale entries
 * from the models store (see index.ts). Regenerate with
 * `tools/pi_provider_catalog.py commandcode`, never by hand.
 *
 * Data: the live /provider/v1/models response for ids and context windows, the
 * command-code bundle's embedded catalog for rates and effort levels, and
 * models.dev for vision flags and output caps. Display names stay curated, and
 * UNAVAILABLE_IDS / DOMINATED_IDS keep a served but unwanted model out of
 * buildModels(). Claude models are served by the anthropic-messages endpoint,
 * every other model by the OpenAI-compatible one.
 */

import type { Api, Model } from "@earendil-works/pi-ai";

export const API_OPENAI: Api = "openai-completions";
export const API_ANTHROPIC: Api = "anthropic-messages";
export const PROVIDER_ID = "commandcode";
export const BASE_URL = "https://api.commandcode.ai/provider/v1";
/** Claude models live on /provider/v1/messages: the base url minus "/v1". */
export const ANTHROPIC_BASE_URL = "https://api.commandcode.ai/provider";

type Effort = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

/** Compact per-model record: only what varies between models. */
interface CompactEntry {
	id: string;
	name: string;
	reasoning: boolean;
	/** Effort levels the model accepts; absent means it picks its own depth. */
	efforts?: Effort[];
	/** Model accepts image input (CLI catalog capabilities). */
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
		id: "claude-sonnet-5", name: "Claude Sonnet 5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-sonnet-4-6", name: "Claude Sonnet 4.6", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
		contextWindow: 1_000_000, maxTokens: 64_000,
	},
	{
		id: "claude-fable-5-1", name: "Claude Fable 5.1", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-fable-5", name: "Claude Fable 5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-5", name: "Claude Opus 5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-4-8", name: "Claude Opus 4.8", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-4-7", name: "Claude Opus 4.7", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5", reasoning: true, vision: true,
		cost: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
		contextWindow: 200_000, maxTokens: 64_000,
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
		id: "gpt-5.6-luna", name: "GPT-5.6 Luna", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.2, output: 1.2, cacheRead: 0.02, cacheWrite: 0.25 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-5.5", name: "GPT-5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 5, output: 30, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 400_000, maxTokens: 128_000,
	},
	{
		id: "gpt-5.4", name: "GPT-5.4", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2.5, output: 15, cacheRead: 0.25, cacheWrite: 0 },
		contextWindow: 400_000, maxTokens: 128_000,
	},
	{
		id: "gpt-5.3-codex", name: "GPT-5.3 Codex", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2, output: 8, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 400_000, maxTokens: 128_000,
	},
	{
		id: "gpt-5.4-mini", name: "GPT-5.4 Mini", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.75, output: 4.5, cacheRead: 0.075, cacheWrite: 0 },
		contextWindow: 400_000, maxTokens: 128_000,
	},
	{
		id: "deepseek/deepseek-v4-pro", name: "DeepSeek V4 Pro", reasoning: true,
		efforts: ["high", "max"],
		cost: { input: 0.66, output: 1.98, cacheRead: 0.022, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek/deepseek-v4-flash", name: "DeepSeek V4 Flash", reasoning: true,
		efforts: ["high", "max"],
		cost: { input: 0.15, output: 0.6, cacheRead: 0.003, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek/deepseek-v4-flash-vision-exp", name: "DeepSeek V4 Flash Vision (exp)", reasoning: true, vision: true,
		efforts: ["high", "max"],
		cost: { input: 0.15, output: 0.6, cacheRead: 0.003, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek/deepseek-v4-flash-fast", name: "DeepSeek V4 Flash Fast", reasoning: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.28, output: 0.56, cacheRead: 0.07, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek/deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.15, output: 0.6, cacheRead: 0.003, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "moonshotai/Kimi-K3", name: "Kimi K3", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 1_000_000,
	},
	{
		id: "moonshotai/Kimi-K2.7-Code", name: "Kimi K2.7 Code", reasoning: true, vision: true,
		cost: { input: 0.95, output: 4, cacheRead: 0.19, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 256_000,
	},
	{
		id: "moonshotai/Kimi-K2.7-Code-Highspeed", name: "Kimi K2.7 Code HighSpeed", reasoning: true, vision: true,
		cost: { input: 1.9, output: 8, cacheRead: 0.38, cacheWrite: 0 },
		contextWindow: 262_000, maxTokens: 262_000,
	},
	{
		id: "moonshotai/Kimi-K2.6", name: "Kimi K2.6", reasoning: true, vision: true,
		cost: { input: 0.95, output: 4, cacheRead: 0.16, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 256_000,
	},
	{
		id: "moonshotai/Kimi-K2.5", name: "Kimi K2.5", reasoning: true, vision: true,
		cost: { input: 0.6, output: 3, cacheRead: 0.1, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 256_000,
	},
	{
		id: "z-ai/glm-5.3-flash", name: "GLM-5.3 Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.15, output: 0.5, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "zai-org/GLM-5.3", name: "GLM-5.3", reasoning: true,
		efforts: ["low", "high", "max"],
		cost: { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "zai-org/GLM-5.2", name: "GLM-5.2", reasoning: true,
		efforts: ["high", "max"],
		cost: { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "zai-org/GLM-5.2-Fast", name: "GLM-5.2 Fast", reasoning: true,
		efforts: ["high", "max"],
		cost: { input: 3, output: 10.25, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "zai-org/GLM-5.1", name: "GLM-5.1", reasoning: true,
		cost: { input: 1.4, output: 4.4, cacheRead: 0.26, cacheWrite: 0 },
		contextWindow: 200_000, maxTokens: 65_536,
	},
	{
		id: "zai-org/GLM-5", name: "GLM-5", reasoning: true,
		cost: { input: 1, output: 3.2, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 200_000, maxTokens: 131_072,
	},
	{
		id: "MiniMaxAI/MiniMax-M3", name: "MiniMax M3", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.3, output: 1.2, cacheRead: 0.06, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 512_000,
	},
	{
		id: "MiniMaxAI/MiniMax-M2.7", name: "MiniMax M2.7", reasoning: true,
		cost: { input: 0.3, output: 1.2, cacheRead: 0.06, cacheWrite: 0 },
		contextWindow: 200_000, maxTokens: 131_072,
	},
	{
		id: "MiniMaxAI/MiniMax-M2.5", name: "MiniMax M2.5", reasoning: true,
		cost: { input: 0.3, output: 1.2, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 200_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.8-Max-0902", name: "Qwen 3.8 Max 0902", reasoning: true, vision: true,
		efforts: ["low", "medium", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.8-Max", name: "Qwen 3.8 Max", reasoning: true, vision: true,
		efforts: ["low", "medium", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 2.5 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.8-27B", name: "Qwen 3.8 27B", reasoning: true, vision: true,
		efforts: ["low", "medium", "xhigh"],
		cost: { input: 0.4, output: 3, cacheRead: 0.04, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 32_768,
	},
	{
		id: "Qwen/Qwen3.8-Flash", name: "Qwen 3.8 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "xhigh"],
		cost: { input: 0.16, output: 0.47, cacheRead: 0.016, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.7-Max", name: "Qwen 3.7 Max", reasoning: true,
		cost: { input: 2.5, output: 7.5, cacheRead: 0.5, cacheWrite: 3.13 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.7-Plus", name: "Qwen 3.7 Plus", reasoning: true, vision: true,
		cost: { input: 0.4, output: 1.6, cacheRead: 0.08, cacheWrite: 0.5 },
		contextWindow: 1_000_000, maxTokens: 64_000,
	},
	{
		id: "Qwen/Qwen3.7-Flash", name: "Qwen 3.7 Flash", reasoning: true, vision: true,
		cost: { input: 0.03, output: 0.13, cacheRead: 0.006, cacheWrite: 0.038 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.6-Max-Preview", name: "Qwen 3.6 Max Preview", reasoning: true,
		cost: { input: 1.3, output: 7.8, cacheRead: 0.26, cacheWrite: 1.63 },
		contextWindow: 200_000, maxTokens: 65_536,
	},
	{
		id: "Qwen/Qwen3.6-Plus", name: "Qwen 3.6 Plus", reasoning: true, vision: true,
		cost: { input: 0.5, output: 3, cacheRead: 0.1, cacheWrite: 0 },
		contextWindow: 200_000, maxTokens: 65_536,
	},
	{
		id: "stepfun/Step-3.7-Flash", name: "Step 3.7 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.2, output: 1.15, cacheRead: 0.04, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 256_000,
	},
	{
		id: "stepfun/Step-3.5-Flash", name: "Step 3.5 Flash", reasoning: true,
		efforts: ["low", "high"],
		cost: { input: 0.09, output: 0.3, cacheRead: 0.02, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 256_000,
	},
	{
		id: "tencent/hy3-paid", name: "Tencent Hy3", reasoning: true,
		efforts: ["low", "high"],
		cost: { input: 0.14, output: 0.58, cacheRead: 0.035, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 128_000,
	},
	{
		id: "tencent/hy4-preview", name: "Tencent Hy4 Preview", reasoning: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.834, output: 2.501, cacheRead: 0.042, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 64_000,
	},
	{
		id: "google/gemini-3.8-flash", name: "Gemini 3.8 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "google/gemini-3.7-flash", name: "Gemini 3.7 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 0.08334 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "google/gemini-3.6-flash", name: "Gemini 3.6 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 7.5, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "google/gemini-3.5-flash", name: "Gemini 3.5 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 9, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "google/gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.3, output: 2.5, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "google/gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.25, output: 1.5, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "sakana/fugu-ultra", name: "Fugu Ultra", reasoning: true, vision: true,
		efforts: ["high", "xhigh"],
		cost: { input: 5, output: 30, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "nvidia/nemotron-3-ultra-550b-a55b", name: "Nemotron 3 Ultra", reasoning: true,
		cost: { input: 0.6, output: 2.4, cacheRead: 0.12, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "thinkingmachines/inkling", name: "Inkling", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "max"],
		cost: { input: 1, output: 4.05, cacheRead: 0.17, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 256_000,
	},
	{
		id: "thinkingmachines/inkling-small", name: "Inkling Small", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "max"],
		cost: { input: 0.5, output: 1.2, cacheRead: 0.1, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 1_000_000,
	},
	{
		id: "meta/muse-spark-1.1", name: "Muse Spark 1.1", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 1.25, output: 4.25, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "meta/muse-spark-1.2", name: "Muse Spark 1.2", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 1.25, output: 4.25, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "meta/muse-spark-1.2-contributor", name: "Muse Spark 1.2 Contributor", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 0.1, output: 0.2, cacheRead: 0.002, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "meta/muse-spark-1.3", name: "Muse Spark 1.3", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 1.25, output: 4.25, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "meta/muse-spark-1.3-contributor", name: "Muse Spark 1.3 Contributor", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 0.1, output: 0.2, cacheRead: 0.002, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "xai/grok-4.5", name: "Grok 4.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500_000, maxTokens: 500_000,
	},
	{
		id: "xai/grok-4.6", name: "Grok 4.6", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500_000, maxTokens: 500_000,
	},
	{
		id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-fable-5-2", name: "Claude Fable 5.2", reasoning: true,
		cost: { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-opus-5-5", name: "Claude Opus 5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "claude-haiku-5-5", name: "Claude Haiku 5.5", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6-astra", name: "GPT-6 Astra", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.2-astra", name: "GPT-6.2 Astra", reasoning: true,
		cost: { input: 8, output: 40, cacheRead: 0.4, cacheWrite: 10 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6.2-sol", name: "GPT-6.2 Sol", reasoning: true,
		cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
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
		id: "gpt-6-sol", name: "GPT-6 Sol", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "gpt-6-luna", name: "GPT-6 Luna", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
		contextWindow: 1_050_000, maxTokens: 128_000,
	},
	{
		id: "deepseek/deepseek-v4.1-flash-fast", name: "DeepSeek V4.1 Flash Fast", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.16, output: 0.58, cacheRead: 0.016, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek/deepseek-v4.1-flash-ultrafast", name: "DeepSeek V4.1 Flash Ultrafast", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 2.4, output: 9.6, cacheRead: 0.048, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "moonshotai/Kimi-K3.1-Pro", name: "Kimi K3.1 Pro", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 1_048_576,
	},
	{
		id: "z-ai/glm-5.3-flashx", name: "GLM-5.3-FlashX", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.37, output: 1.25, cacheRead: 0.075, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "minimax/minimax-m3.1-flash", name: "MiniMax-M3.1-Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh", "max"],
		cost: { input: 0.15, output: 0.6, cacheRead: 0.015, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 512_000,
	},
	{
		id: "ornith/ornith-1.5-122b", name: "Ornith 1.5 122B", reasoning: true, vision: true,
		cost: { input: 0.16, output: 0.64, cacheRead: 0.02, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 32_768,
	},
	{
		id: "xiaomi/mimo-v2.6-pro", name: "MiMo-V2.6-Pro", reasoning: true, vision: true,
		cost: { input: 0.435, output: 0.87, cacheRead: 0.0036, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "xiaomi/mimo-v2.6-pro-ultraspeed", name: "MiMo-V2.6-Pro-UltraSpeed", reasoning: true, vision: true,
		cost: { input: 4.35, output: 8.7, cacheRead: 0.036, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "xiaomi/mimo-v2.6-flash", name: "MiMo-V2.6-Flash", reasoning: true, vision: true,
		cost: { input: 0.14, output: 0.28, cacheRead: 0.0028, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen4-Max", name: "Qwen 4 Max", reasoning: true,
		cost: { input: 1.5, output: 4.5, cacheRead: 0.075, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.8-Omni-Flash", name: "Qwen3.8 Omni Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "xhigh"],
		cost: { input: 0.15, output: 0.47, cacheRead: 0.016, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "Qwen/Qwen3.8-Max-Prime", name: "Qwen 3.8 Max Prime", reasoning: true, vision: true,
		efforts: ["low", "medium", "xhigh"],
		cost: { input: 4, output: 12, cacheRead: 0.5, cacheWrite: 5 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "meituan/LongCat-2.0", name: "LongCat-2.0", reasoning: true,
		cost: { input: 0.3, output: 1.2, cacheRead: 0.006, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "stepfun/Step-5-Preview", name: "Step 5 Preview", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1, output: 2.7, cacheRead: 0.05, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 1_000_000,
	},
	{
		id: "tencent/hy4", name: "Tencent Hy4", reasoning: true,
		cost: { input: 0.417, output: 1.2505, cacheRead: 0.021, cacheWrite: 0 },
		contextWindow: 1_024_000, maxTokens: 65_536,
	},
	{
		id: "tencent/hy4-flash", name: "Tencent Hy4 Flash", reasoning: true,
		cost: { input: 0.035, output: 0.1405, cacheRead: 0.0015, cacheWrite: 0 },
		contextWindow: 1_024_000, maxTokens: 65_536,
	},
	{
		id: "google/gemini-4-carbon", name: "Gemini 4 Carbon", reasoning: true,
		cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 32_768,
	},
	{
		id: "google/gemini-4-neon", name: "Gemini 4 Neon", reasoning: true,
		cost: { input: 3, output: 15, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "google/gemini-4-argon", name: "Gemini 4 Argon", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "nvidia/nemotron-3.5-super-vl", name: "Nemotron 3.5 Super VL 120B A12B", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.2, output: 0.5, cacheRead: 0.04, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 8_192,
	},
	{
		id: "thinkingmachines/inkling-2-mini", name: "Inkling 2 Mini", reasoning: true,
		cost: { input: 0.075, output: 0.3, cacheRead: 0.015, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "recursive/flint-v1.0:free", name: "Flint", reasoning: true,
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 235_929,
	},
	{
		id: "stealth/glyph-cluster:free", name: "Glyph Cluster", reasoning: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 256_000,
	},
	{
		id: "inclusionai/ling-3.1-flash", name: "Ling 3.1 Flash", reasoning: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.3, output: 0.9, cacheRead: 0.06, cacheWrite: 0 },
		contextWindow: 262_144, maxTokens: 32_768,
	},
	{
		id: "inclusionai/ling-3.1-flash-1019", name: "Ling 3.1 Flash 1019", reasoning: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.3, output: 0.9, cacheRead: 0.06, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "meta/muse-spark-open", name: "Muse Spark Open", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.25, output: 4.25, cacheRead: 0.15, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "meta/muse-wonder-1.0", name: "Muse Wonder", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "meta/muse-ember", name: "Muse Ember", reasoning: true,
		cost: { input: 0.1, output: 0.5, cacheRead: 0.004, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 524_288,
	},
	{
		id: "xai/grok-4.7", name: "Grok 4.7", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 2, output: 6, cacheRead: 0.5, cacheWrite: 0 },
		contextWindow: 500_000, maxTokens: 500_000,
	},
	{
		id: "mistral/mistral-large-4", name: "Mistral Large 4", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.36, output: 4.18, cacheRead: 0.14, cacheWrite: 0 },
		contextWindow: 524_288, maxTokens: 262_144,
	},
];

function apiForId(id: string): Api {
	return id.startsWith("claude-") ? API_ANTHROPIC : API_OPENAI;
}

function baseUrlFor(api: Api): string {
	return api === API_ANTHROPIC ? ANTHROPIC_BASE_URL : BASE_URL;
}

/** Map effort levels onto pi's thinking levels; unsupported levels stay null. */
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

/** The static seed catalog, with all invariants applied. */
export function buildModels(): Model<Api>[] {
	return CATALOG.filter((entry) => !EXCLUDED_IDS.has(entry.id)).map(toModel);
}

/**
 * Models verified unreachable on the caller's plan (live probe 2026-09-11):
 * every claude-* and most 5.x GPTs return MODEL_NOT_IN_PLAN (Pro+ or extra
 * on-demand usage), older Gemini flash models and sakana/fugu-ultra are
 * gated the same way, and zai-org/GLM-5.2-Fast + MiniMaxAI/MiniMax-M2.7 fail
 * with "No available providers match" on all backends. Refresh this set
 * whenever the plan changes.
 */
export const UNAVAILABLE_IDS = new Set([
	"claude-sonnet-5-5",
	"claude-sonnet-5",
	"claude-sonnet-4-6",
	"claude-fable-5-2",
	"claude-fable-5-1",
	"claude-fable-5",
	"claude-opus-5-5",
	"claude-opus-5",
	"claude-opus-4-8",
	"claude-opus-4-7",
	"claude-haiku-5-5",
	"claude-haiku-4-5-20251001",
	"gpt-6-astra",
	"gpt-6.2-astra",
	"gpt-6.2-sol",
	"gpt-6.1-sol",
	"gpt-6.1-terra",
	"gpt-6-sol",
	"gpt-6-luna",
	"gpt-5.6-terra",
	"gpt-5.5",
	"gpt-5.4",
	"gpt-5.3-codex",
	"gpt-5.4-mini",
	"google/gemini-3.6-flash",
	"google/gemini-3.5-flash",
	"google/gemini-3.5-flash-lite",
	"google/gemini-3.1-flash-lite",
	// Gemini 4 replaces the flash generation on the same plan tier.
	"google/gemini-4-argon",
	"google/gemini-4-carbon",
	"google/gemini-4-neon",
	"sakana/fugu-ultra",
	"meta/muse-spark-1.1",
	"zai-org/GLM-5.2-Fast",
	"MiniMaxAI/MiniMax-M2.7",
]);

/**
 * Models that work but are dominated by a kept model (worse or equal
 * intelligence/coding index at a higher or equal price — Artificial Analysis
 * free-tier benchmarks, 2026-09-11). The live /models overlay would otherwise
 * resurrect them on refresh.
 */
export const DOMINATED_IDS = new Set([
	// GLM-5/5.1/5.2: ii 27.9 @ $3.20 — glm-5.3-flash beats them at $0.50
	"zai-org/GLM-5",
	"zai-org/GLM-5.1",
	"zai-org/GLM-5.2",
	// gpt-5.6-sol: ii 33.8 @ $20 — luna beats it at $1.20
	"gpt-5.6-sol",
	// old Kimi generations; kimi-k3 + K2.6 cover the family
	"moonshotai/Kimi-K2.5",
	"moonshotai/Kimi-K2.7-Code",
	"moonshotai/Kimi-K2.7-Code-Highspeed",
	// identical benchmarks to mimo-v2.5-pro
	"xiaomi/mimo-v2.5",
	// identical scores to each other; tinker-70b also dead on the endpoint
	"thinkingmachines/inkling",
	"thinkingmachines/inkling-small",
	// grok-4.6 supersedes at the same price
	"xai/grok-4.5",
	// ii 22.8 dominated by M3 at the same price
	"MiniMaxAI/MiniMax-M2.5",
	// previous gen; Step-3.7-Flash is current
	"stepfun/Step-3.5-Flash",
	// 1.3 is the current generation
	"meta/muse-spark-1.2",
	"meta/muse-spark-1.2-contributor",

	// Superseded generations: an older generation replaced outright by a kept
	// newer-gen model from the same family.
	// Qwen 3.6/3.7 → the 3.8 family
	"Qwen/Qwen3.6-Max-Preview",
	"Qwen/Qwen3.6-Plus",
	"Qwen/Qwen3.7-Max",
	"Qwen/Qwen3.7-Plus",
	"Qwen/Qwen3.7-Flash",
	// pinned snapshot behind the undated Qwen3.8-Max alias
	"Qwen/Qwen3.8-Max-0902",
	// Kimi-K2.6 → Kimi-K3
	"moonshotai/Kimi-K2.6",
	// muse-spark 1.2 → 1.3 (1.2-contributor already excluded above)
	// hy3 → hy4-preview (preview caveat: hy3 was the last stable)
	"tencent/hy3-paid",
	// hy4-preview is the current Tencent flagship; hy4 stays on the endpoint but
	// is not worth a second entry, and hy4-flash is its cheaper tier
	"tencent/hy4",
	"tencent/hy4-flash",
	// Fugu Ultra's mainstream replacement is grok-4.7 at the same tier
	"xai/grok-4.5",
	// muse-wonder is a bigger sibling of muse-ember at the same rate band
	"meta/muse-ember",
]);

/** Ids never surfaced to the user, for any reason. */
const EXCLUDED_IDS = new Set([...UNAVAILABLE_IDS, ...DOMINATED_IDS]);
