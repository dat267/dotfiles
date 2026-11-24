/**
 * hyper/catalog.ts: single model-construction seam.
 *
 * CATALOG holds compact records (only fields that vary between models);
 * buildModels() fills the invariants (api, provider, baseUrl, input, compat).
 * Data fields (cost, limits, efforts, vision) are generated from the live
 * API: regenerate with `tools/pi_provider_catalog.py hyper`, never by hand.
 * Display names, order, and EXCLUDED_IDS stay curated. Still no fetchModels
 * overlay at startup (see index.ts).
 */

import type { Api, Model } from "@earendil-works/pi-ai";

export const API: Api = "openai-completions";
export const PROVIDER_ID = "hyper";
export const BASE_URL = "https://hyper.charm.land/v1";

const COMPAT_REASONING = {
	supportsStore: false,
	supportsReasoningEffort: true,
	thinkingFormat: "deepseek" as const,
	maxTokensField: "max_tokens" as const,
};

const COMPAT_NOREASON = {
	supportsStore: false,
	supportsReasoningEffort: false,
	thinkingFormat: "deepseek" as const,
	maxTokensField: "max_tokens" as const,
};

/** Provider-side reasoning-effort vocabulary the hyper API accepts. */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

/** Compact per-model record: only what varies between models. */
export interface CompactEntry {
	id: string;
	name: string;
	reasoning: boolean;
	/**
	 * Effort levels the model actually supports; drives thinkingLevelMap. Absent
	 * for a model the API publishes no levels for (the prism family).
	 */
	efforts?: Effort[];
	cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
	contextWindow: number;
	maxTokens: number;
	/** Model accepts image input (API: capabilities.vision). */
	vision?: boolean;
}

const CATALOG: CompactEntry[] = [
	{
		id: "glm-5.3", name: "GLM-5.3", reasoning: true,
		efforts: ["low", "high", "max"],
		cost: { input: 1.52432, output: 4.79072, cacheRead: 0.283088, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "glm-5.3-flash", name: "GLM-5.3 Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.16332, output: 0.5444, cacheRead: 0.031575, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 131_072,
	},
	{
		id: "kimi-k3", name: "Kimi K3", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 3.2664, output: 16.332, cacheRead: 0.32664, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 16_000,
	},
	{
		id: "minimax-m3", name: "MiniMax M3", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.32664, output: 1.30656, cacheRead: 0.064239, cacheWrite: 0 },
		contextWindow: 512_000, maxTokens: 512_000,
	},
	{
		id: "qwen3.8-flash", name: "Qwen3.8 Flash", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.15, output: 0.47, cacheRead: 0.016, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "qwen3.8-max", name: "Qwen3.8 Max", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 65_536,
	},
	{
		id: "prism", name: "Prism", reasoning: false, vision: true,
		cost: { input: 2.2, output: 11, cacheRead: 0.22, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "prism-flash", name: "Prism Flash", reasoning: false, vision: true,
		cost: { input: 0.33, output: 1.31, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "deepseek-v4.1-flash-1017", name: "DeepSeek V4.1 Flash 1017", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.33, output: 1.31, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 262_144,
	},
	{
		id: "deepseek-v4.1-flash-1017-economy", name: "DeepSeek V4.1 Flash 1017 (Economy)", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.2, output: 0.6, cacheRead: 0.01, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 384_000,
	},
	{
		id: "deepseek-v4-pro-0813", name: "DeepSeek V4 Pro 0813", reasoning: true,
		efforts: ["low", "high", "max"],
		cost: { input: 1.437216, output: 4.311648, cacheRead: 0.047907, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 262_144,
	},
	{
		id: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 2.2, output: 11, cacheRead: 0.22, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 262_144,
	},
	{
		id: "inkling", name: "Inkling", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.0888, output: 4.40964, cacheRead: 0.185096, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 65_536,
	},
	{
		id: "qwen4-max", name: "Qwen4-Max", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 1.5, output: 4.5, cacheRead: 0.075, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "qwen3.8-27b", name: "Qwen3.8-27B", reasoning: true, vision: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.5, output: 3, cacheRead: 0.1, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "qwen3.8-2.4t-a95b", name: "Qwen3.8-2.4T-A95B", reasoning: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 2, output: 6, cacheRead: 0.25, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 128_000,
	},
	{
		id: "gpt-oss-120b", name: "gpt-oss-120b", reasoning: true,
		efforts: ["low", "medium", "high"],
		cost: { input: 0.178, output: 0.68, cacheRead: 0.089, cacheWrite: 0 },
		contextWindow: 131_072, maxTokens: 13_107,
	},
	{
		id: "gemma-4-26b-a4b-it", name: "Gemma 4 26B A4B", reasoning: false,
		cost: { input: 0.098, output: 0.334, cacheRead: 0.049, cacheWrite: 0 },
		contextWindow: 256_000, maxTokens: 25_600,
	},
	{
		id: "muse-spark-open", name: "Muse Spark Open", reasoning: true, vision: true,
		efforts: ["low", "medium", "high", "xhigh"],
		cost: { input: 1.4, output: 4.65, cacheRead: 0.17, cacheWrite: 0 },
		contextWindow: 1_048_576, maxTokens: 1_048_576,
	},
];

/** Build one full Model from a compact record. */
function toModel(entry: CompactEntry): Model<typeof API> {
	// An entry with no effort list has no level map: the API publishes levels for
	// every model that accepts them, and the prism family takes none.
	const efforts = entry.efforts ?? [];
	const levelMap = {
		off: null, minimal: null,
		low: efforts.includes("low") ? "low" : null,
		medium: efforts.includes("medium") ? "medium" : null,
		high: efforts.includes("high") ? "high" : null,
		xhigh: efforts.includes("xhigh") ? "xhigh" : null,
		max: efforts.includes("max") ? "max" : null,
	} as Model<typeof API>["thinkingLevelMap"];
	return {
		id: entry.id,
		name: entry.name,
		api: API,
		provider: PROVIDER_ID,
		baseUrl: BASE_URL,
		reasoning: entry.reasoning,
		...(entry.reasoning ? { thinkingLevelMap: levelMap } : {}),		input: entry.vision ? ["text", "image"] : ["text"],
		cost: entry.cost,
		contextWindow: entry.contextWindow,
		maxTokens: entry.maxTokens,
		compat: entry.reasoning ? COMPAT_REASONING : COMPAT_NOREASON,
	};
}

/**
 * Served models that are deliberately not offered: prism-core duplicates the
 * Prism family's price and window under a second name, so pi lists one Prism.
 * tools/pi_provider_catalog.py reads this set and never appends an id in it.
 */
export const EXCLUDED_IDS = new Set(["prism-core"]);

/** The static catalog, with all invariants applied. */
export function buildModels(): Model<typeof API>[] {
	return CATALOG.filter((entry) => !EXCLUDED_IDS.has(entry.id)).map(toModel);
}
