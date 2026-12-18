/**
 * OpenDesign Cloud provider extension for pi
 *
 * Registers OpenDesign Cloud (https://open-design.ai/help/cloud-api/) with
 * the static catalog from catalog.ts. No fetchModels overlay: pi refreshes
 * at startup with allowNetwork=false and would restore stale entries from
 * ~/.pi/agent/models-store.json anyway. The catalog is kept in sync with
 * OpenDesign's public model-prices endpoint and models.dev by the repo's
 * `tools/pi_provider_catalog.py`, run by hand: `--check` shows drift, a
 * plain run rewrites it. Models are plan-gated on the account; an
 * unentitled model returns an error from the API instead of hiding here.
 *
 * Auth: ~/.pi/agent/auth.json (provider id "opendesign") or
 * OPENDESIGN_API_KEY env var.
 */

import { anthropicMessagesApi, openAICompletionsApi } from "@earendil-works/pi-ai/compat";
import { createProvider, envApiKeyAuth } from "@earendil-works/pi-ai";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { API_ANTHROPIC, API_OPENAI, BASE_URL, PROVIDER_ID, buildModels } from "./catalog.ts";

export function registerOpenDesign(pi: ExtensionAPI) {
	const provider = createProvider({
		id: PROVIDER_ID,
		name: "OpenDesign",
		baseUrl: BASE_URL,
		auth: { apiKey: envApiKeyAuth("OpenDesign API key", ["OPENDESIGN_API_KEY"]) },
		models: buildModels(),
		api: {
			[API_OPENAI]: openAICompletionsApi(),
			[API_ANTHROPIC]: anthropicMessagesApi(),
		},
	});

	pi.registerProvider(provider);
}
