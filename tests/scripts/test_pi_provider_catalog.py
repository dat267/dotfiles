"""Tests for pi_provider_catalog: sync the provider catalogs from source.

Seams: the per-provider source parsers (hyper API, command-code bundle,
models.dev, the live id/context list), the merge that resolves them into one
record, the CATALOG rewrites (splice, curation, idempotence), the drift report,
and the CLI with a fake opener.
"""

import io
import json
import os
import unittest
from unittest import mock

import _loader

catalog_tool = _loader.load("pi_provider_catalog")

CATALOG_TS = """/**
 * header preserved
 */

export interface CompactEntry {
	id: string;
}

const CATALOG: CompactEntry[] = [
	{
		id: "glm-5.3-flash", name: "GLM-5.3 Flash", reasoning: true, vision: true,
		efforts: ["low", "high", "max"],
		cost: { input: 0.15, output: 0.5, cacheRead: 0.03, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "no-efforts", name: "No Efforts", reasoning: false, vision: true,
		cost: { input: 2.2, output: 11, cacheRead: 0.22, cacheWrite: 0 },
		contextWindow: 1_000_000, maxTokens: 131_072,
	},
	{
		id: "drifted", name: "Curated Name", reasoning: true,
		efforts: ["high", "max"],
		cost: { input: 0.5, output: 1, cacheRead: 0.05, cacheWrite: 0 },
		contextWindow: 100_000, maxTokens: 8_000,
	},
];

/** The static catalog, with all invariants applied. */
export const EXCLUDED_IDS = new Set(["excluded-model"]);

export function buildModels() {
	return CATALOG.map(toModel);
}
"""

HYPER_PAYLOAD = {
    "data": [
        {
            "id": "glm-5.3-flash",
            "display_name": "GLM 5.3 Flash",
            "context_window": 1048576,
            "max_output_tokens": 131072,
            "capabilities": {"vision": True},
            "reasoning": {"effort_levels": [{"value": "low"}, {"value": "none"}]},
            "pricing": {"input": 0.15, "output": 0.5, "cache_hit": 0.03, "cache_create": 0},
        },
        {
            "id": "no-efforts",
            "display_name": "No Efforts",
            "context_window": 1000000,
            "max_output_tokens": 131072,
            "capabilities": {"vision": True},
            "reasoning": {"effort_levels": []},
            "pricing": {"input": 2.2, "output": 11, "cache_hit": 0.22, "cache_create": 0},
        },
        {
            "id": "drifted",
            "display_name": "Renamed Upstream",
            "context_window": 200000,
            "max_output_tokens": 16000,
            "capabilities": {"vision": False},
            "reasoning": {"effort_levels": [{"value": "high"}]},
            "pricing": {"input": 0.6, "output": 1.2, "cache_hit": 0.06, "cache_create": 0},
        },
    ]
}

COMMANDCODE_PAYLOAD = {
    "data": [
        {"id": "glm-5.3-flash", "context_length": 1000000},
        {"id": "unpriced-model", "context_length": 200000},
    ]
}

BUNDLE_SOURCE = """x={aliases:[],behaviorProfile:"standard-v1",category:"opensource",context_length:1e6,display:{badge:null,description:"d",group:"Open Source",label:"GLM 5.3 Flash",notice:null,order:1},id:"glm-5.3-flash",inputModalities:["text","image"],maxOutputTokens:null,minimumPlan:"individual-go",name:"GLM-5.3-Flash",object:"model",owned_by:"command-code",pricing:{cacheReadCost:.03,inputCost:.15,outputCost:.5},reasoningEfforts:["low","high","max"],zdr:!0}
y={aliases:[],behaviorProfile:"standard-v1",category:"opensource",context_length:2e5,display:{badge:null,description:"d",group:"Open Source",label:"No Efforts",notice:null,order:2},id:"no-efforts",inputModalities:["text"],maxOutputTokens:null,minimumPlan:"individual-go",name:"No Efforts",object:"model",owned_by:"command-code",pricing:{cacheReadCost:.02,inputCost:.4,outputCost:.8},reasoningEfforts:null,zdr:!0}
"""

MODELS_DEV_PAYLOAD = {
    "commandcode": {
        "models": {
            "glm-5.3-flash": {
                "name": "GLM-5.3-Flash",
                "reasoning_options": [{"type": "effort", "values": ["low", "high", "minimal"]}],
                "modalities": {"input": ["text", "image"]},
                "limit": {"context": 1048576, "output": 131072},
                "cost": {"input": 0.15, "output": 0.5, "cache_read": 0.03},
            },
            "no-efforts": {
                "name": "No Efforts",
                "reasoning_options": [],
                "modalities": {"input": ["text"]},
                "limit": {"context": 1000000, "output": 131072},
                "cost": {"input": 2.2, "output": 11, "cache_read": 0.22},
            },
            "unpriced-model": {
                "name": "Unpriced",
                "reasoning_options": [],
                "modalities": {"input": ["text"]},
                "limit": {"context": 200000, "output": 1000},
            },
        }
    }
}


class HyperSourceCase(unittest.TestCase):
    def test_maps_pricing_limits_vision_and_efforts(self):
        models = catalog_tool.hyper_models(HYPER_PAYLOAD)
        glm = models["glm-5.3-flash"]
        self.assertEqual(glm["contextWindow"], 1048576)
        self.assertEqual(glm["maxTokens"], 131072)
        self.assertTrue(glm["vision"])
        self.assertEqual(glm["cost"]["cacheRead"], 0.03)
        # "none" is not expressible in the compact entry and is dropped.
        self.assertEqual(glm["efforts"], ["low"])

    def test_efforts_decide_whether_a_model_is_a_reasoning_model(self):
        models = catalog_tool.hyper_models(HYPER_PAYLOAD)
        self.assertTrue(models["glm-5.3-flash"]["reasoning"])
        self.assertFalse(models["no-efforts"]["reasoning"])


class CommandCodeSourceCase(unittest.TestCase):
    def test_bundle_parses_efforts_vision_and_rates(self):
        models = catalog_tool.commandcode_cli_models(BUNDLE_SOURCE)
        glm = models["glm-5.3-flash"]
        self.assertEqual(glm["efforts"], ["low", "high", "max"])
        self.assertTrue(glm["vision"])
        self.assertEqual(glm["cost"]["input"], 0.15)
        self.assertEqual(glm["cost"]["cacheRead"], 0.03)
        # A null effort list means "no levels", not "unknown".
        self.assertEqual(models["no-efforts"]["efforts"], [])
        self.assertFalse(models["no-efforts"]["vision"])

    def test_merge_prefers_the_bundle_then_models_dev_per_field(self):
        contexts = catalog_tool.commandcode_contexts(COMMANDCODE_PAYLOAD)
        merged = catalog_tool.merge_commandcode(
            contexts,
            catalog_tool.commandcode_cli_models(BUNDLE_SOURCE),
            catalog_tool.models_dev_models(MODELS_DEV_PAYLOAD, "commandcode"),
        )
        glm = merged["glm-5.3-flash"]
        # The API decides the window; the bundle decides efforts; nothing wins
        # over a published number with a guess.
        self.assertEqual(glm["contextWindow"], 1000000)
        self.assertEqual(glm["efforts"], ["low", "high", "max"])

    def test_merge_leaves_an_unpriced_model_unpriced(self):
        contexts = catalog_tool.commandcode_contexts(COMMANDCODE_PAYLOAD)
        merged = catalog_tool.merge_commandcode(
            contexts,
            catalog_tool.commandcode_cli_models(BUNDLE_SOURCE),
            catalog_tool.models_dev_models(MODELS_DEV_PAYLOAD, "commandcode"),
        )
        self.assertIsNone(merged["unpriced-model"]["cost"]["input"])

    def test_merge_records_zero_cache_write_when_no_source_publishes_one(self):
        contexts = catalog_tool.commandcode_contexts(COMMANDCODE_PAYLOAD)
        merged = catalog_tool.merge_commandcode(
            contexts,
            catalog_tool.commandcode_cli_models(BUNDLE_SOURCE),
            catalog_tool.models_dev_models(MODELS_DEV_PAYLOAD, "commandcode"),
        )
        self.assertEqual(merged["glm-5.3-flash"]["cost"]["cacheWrite"], 0)

    def test_merge_keeps_the_files_output_cap_when_no_source_publishes_one(self):
        contexts = {"known": 1_000_000}
        current = {"known": {"maxTokens": 64_000}}
        merged = catalog_tool.merge_commandcode(contexts, {}, {}, current)
        self.assertEqual(merged["known"]["maxTokens"], 64_000)

    def test_merge_clamps_an_output_cap_wider_than_the_window(self):
        contexts = {"known": 100_000}
        dev = catalog_tool.models_dev_models(
            {"commandcode": {"models": {"known": {"limit": {"context": 100_000, "output": 200_000}}}}},
            "commandcode",
        )
        merged = catalog_tool.merge_commandcode(contexts, {}, dev)
        self.assertEqual(merged["known"]["maxTokens"], 100_000)


class RegenerateCase(unittest.TestCase):
    def sources(self):
        return catalog_tool.hyper_models(HYPER_PAYLOAD)

    def test_rewrites_data_but_keeps_curated_names_and_order(self):
        updated = catalog_tool.regenerate(CATALOG_TS, self.sources())
        self.assertIn('id: "drifted", name: "Curated Name", reasoning: true,', updated)
        # data follows the source, the curated name does not
        self.assertIn("contextWindow: 200_000, maxTokens: 16_000,", updated)
        self.assertIn(
            '\t\tid: "glm-5.3-flash", name: "GLM-5.3 Flash", reasoning: true, vision: true,',
            updated,
        )
        # the header and the code below the array stay byte-identical
        self.assertIn(" * header preserved", updated)
        self.assertIn("export function buildModels()", updated)

    def test_an_entry_without_efforts_is_written_without_the_line(self):
        updated = catalog_tool.regenerate(CATALOG_TS, self.sources())
        block = updated[updated.index('id: "no-efforts"'):]
        self.assertNotIn("efforts:", block[: block.index("cost:")])

    def test_a_served_but_curated_out_model_is_not_appended(self):
        sources = dict(self.sources())
        sources["excluded-model"] = dict(
            sources["glm-5.3-flash"], id="excluded-model", name="Excluded"
        )
        updated = catalog_tool.regenerate(
            CATALOG_TS, sources, curated=catalog_tool.curated_out(CATALOG_TS)
        )
        self.assertNotIn('id: "excluded-model"', updated)

    def test_a_new_model_is_appended_with_its_source_name(self):
        sources = dict(self.sources())
        sources["brand-new"] = dict(sources["glm-5.3-flash"], id="brand-new", name="Brand New")
        updated = catalog_tool.regenerate(CATALOG_TS, sources)
        self.assertIn('id: "brand-new", name: "Brand New"', updated)

    def test_an_unpriced_new_model_is_not_appended(self):
        sources = dict(self.sources())
        sources["unpriced"] = dict(
            sources["glm-5.3-flash"],
            id="unpriced",
            cost={"input": None, "output": None, "cacheRead": None, "cacheWrite": None},
        )
        updated = catalog_tool.regenerate(CATALOG_TS, sources)
        self.assertNotIn('id: "unpriced"', updated)

    def test_a_model_no_longer_served_is_dropped(self):
        sources = {k: v for k, v in self.sources().items() if k != "no-efforts"}
        updated = catalog_tool.regenerate(CATALOG_TS, sources)
        self.assertNotIn('id: "no-efforts"', updated)

    def test_regeneration_is_idempotent_and_keeps_the_array_boundaries(self):
        once = catalog_tool.regenerate(CATALOG_TS, self.sources())
        twice = catalog_tool.regenerate(once, self.sources())
        self.assertEqual(once, twice)
        self.assertIn("[\n\t{\n", once)
        self.assertIn("\t},\n];", once)
        self.assertNotIn("\t},\n\n];", once)

    def test_duplicate_entries_abort_rather_than_dropping_one(self):
        ts = CATALOG_TS.replace('id: "drifted"', 'id: "glm-5.3-flash"')
        with self.assertRaises(ValueError):
            catalog_tool.regenerate(ts, self.sources())


class ReportCase(unittest.TestCase):
    def test_reports_field_level_drift_and_excludes_names(self):
        report = catalog_tool.diff_catalog(CATALOG_TS, catalog_tool.hyper_models(HYPER_PAYLOAD))
        changed = {(c["id"], c["field"]) for c in report["changes"]}
        self.assertIn(("glm-5.3-flash", "contextWindow"), changed)
        self.assertIn(("drifted", "cost.input"), changed)
        self.assertNotIn("name", [c["field"] for c in report["changes"]])

    def test_reports_unpriced_models_separately_from_new_ones(self):
        contexts = catalog_tool.commandcode_contexts(COMMANDCODE_PAYLOAD)
        merged = catalog_tool.merge_commandcode(
            contexts,
            catalog_tool.commandcode_cli_models(BUNDLE_SOURCE),
            catalog_tool.models_dev_models(MODELS_DEV_PAYLOAD, "commandcode"),
        )
        report = catalog_tool.diff_catalog(CATALOG_TS, merged)
        self.assertIn("unpriced-model", report["unpriced"])
        self.assertNotIn("unpriced-model", report["api_only"])

    def test_curated_out_ids_are_not_reported_as_new(self):
        sources = dict(catalog_tool.hyper_models(HYPER_PAYLOAD))
        sources["excluded-model"] = dict(
            sources["glm-5.3-flash"], id="excluded-model", name="Excluded"
        )
        report = catalog_tool.diff_catalog(CATALOG_TS, sources)
        self.assertNotIn("excluded-model", report["api_only"])

    def test_curated_out_reads_both_exclusion_shapes(self):
        self.assertEqual(catalog_tool.curated_out(CATALOG_TS), {"excluded-model"})
        nested = CATALOG_TS.replace(
            'export const EXCLUDED_IDS = new Set(["excluded-model"]);',
            'const EXCLUDED_IDS = new Set([...UNAVAILABLE_IDS, ...DOMINATED_IDS]);\n'
            'export const UNAVAILABLE_IDS = new Set(["a"]);\n'
            'export const DOMINATED_IDS = new Set(["b"]);',
        )
        self.assertEqual(catalog_tool.curated_out(nested), {"a", "b"})


class CliPathCase(unittest.TestCase):
    def test_cli_is_resolved_from_the_binary_on_path(self):
        tmp = _loader.tempdir()
        dist = os.path.join(tmp, "node_modules", "command-code", "dist")
        os.makedirs(dist)
        entry = os.path.join(dist, "index.mjs")
        cli = os.path.join(dist, "cli.mjs")
        for path in (entry, cli):
            with open(path, "w") as handle:
                handle.write("// fixture\n")
        with mock.patch.object(catalog_tool.shutil, "which", return_value=entry):
            self.assertEqual(
                os.path.realpath(str(catalog_tool.find_commandcode_cli())),
                os.path.realpath(cli),
            )

    def test_missing_cli_returns_none(self):
        with mock.patch.object(catalog_tool.shutil, "which", return_value=None):
            self.assertIsNone(catalog_tool.find_commandcode_cli())


class FakeResponse:
    def __init__(self, payload):
        self._buf = io.BytesIO(json.dumps(payload).encode("utf-8"))

    def read(self):
        return self._buf.read()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


class CliCase(unittest.TestCase):
    def setUp(self):
        self.tmp = _loader.tempdir()
        self.addCleanup(lambda: None)
        # Redirect the tool's caches and target paths into the temp dir.
        self.addCleanup(setattr, catalog_tool, "CACHE_DIR", catalog_tool.CACHE_DIR)
        catalog_tool.CACHE_DIR = catalog_tool.Path(self.tmp) / "cache"

    def fake_opener(self, seen, payloads=None):
        payloads = payloads or {}

        def opener(request, timeout=0):
            seen.append(request.full_url)
            return FakeResponse(payloads.get(request.full_url, HYPER_PAYLOAD))

        return opener

    def test_check_reports_drift_and_exits_1_without_writing(self):
        seen = []
        target = catalog_tool.Path(self.tmp) / "catalog.ts"
        target.write_text(CATALOG_TS, encoding="utf-8")
        original = catalog_tool.PROVIDERS
        self.addCleanup(setattr, catalog_tool, "PROVIDERS", original)
        catalog_tool.PROVIDERS = target.parent
        (target.parent / "hyper").mkdir()
        (target.parent / "hyper" / "catalog.ts").write_text(CATALOG_TS, encoding="utf-8")

        code = catalog_tool.main(
            ["hyper", "--check"], opener=self.fake_opener(seen)
        )
        self.assertEqual(code, 1)
        self.assertEqual((target.parent / "hyper" / "catalog.ts").read_text(encoding="utf-8"), CATALOG_TS)

    def test_write_updates_the_file_and_a_second_run_is_in_sync(self):
        seen = []
        original = catalog_tool.PROVIDERS
        self.addCleanup(setattr, catalog_tool, "PROVIDERS", original)
        catalog_tool.PROVIDERS = catalog_tool.Path(self.tmp)
        (catalog_tool.PROVIDERS / "hyper").mkdir()
        target = catalog_tool.PROVIDERS / "hyper" / "catalog.ts"
        target.write_text(CATALOG_TS, encoding="utf-8")

        self.assertEqual(catalog_tool.main(["hyper"], opener=self.fake_opener(seen)), 0)
        updated = target.read_text(encoding="utf-8")
        self.assertNotEqual(updated, CATALOG_TS)
        self.assertEqual(catalog_tool.main(["hyper", "--check"], opener=self.fake_opener(seen)), 0)

    def test_the_request_carries_a_user_agent(self):
        # Command Code answers 403 to the default Python-urllib agent.
        seen = []
        captured = {}

        def opener(request, timeout=0):
            captured["agent"] = request.get_header("User-agent")
            return FakeResponse(HYPER_PAYLOAD)

        catalog_tool.fetch_json(catalog_tool.HYPER_URL, opener=opener)
        self.assertEqual(captured["agent"], catalog_tool.USER_AGENT)

    def test_offline_reads_the_cached_copy(self):
        catalog_tool.CACHE_DIR.mkdir(parents=True, exist_ok=True)
        cache = catalog_tool.CACHE_DIR / (
            catalog_tool.re.sub(r"[^a-z0-9]+", "-", catalog_tool.HYPER_URL.lower()).strip("-") + ".json"
        )
        cache.write_text(json.dumps(HYPER_PAYLOAD), encoding="utf-8")

        def explode(request, timeout=0):
            raise AssertionError("--offline must not fetch")

        models = catalog_tool.hyper_sources(opener=explode, offline=True)
        self.assertIn("glm-5.3-flash", models)


OPENDESIGN_PAYLOAD = {
    "data": [
        {
            "model": "claude-sonnet-5.5",
            "pricing": {"input": 2, "output": 10, "cacheRead": 0.2, "cacheWrite": 2.5},
        },
        {
            "model": "deepseek-v4.1-flash",
            "pricing": {"input": 0.3, "output": 1.2, "cacheRead": 0.006},
        },
        {
            "model": "deepseek-v4.1-flash-eco",
            "pricing": {"input": 0.3, "output": 1.2, "cacheRead": 0.006},
        },
        {"model": "unknown-model", "pricing": {"input": 1, "output": 2}},
        {"model": "no-price", "pricing": {}},
    ]
}

OPENDESIGN_DEV_PAYLOAD = {
    "anthropic": {
        "models": {
            "claude-sonnet-5-5": {
                "name": "Claude Sonnet 5.5",
                "reasoning": True,
                "reasoning_options": [
                    {"type": "effort", "values": ["max", "low", "off", "medium"]}
                ],
                "modalities": {"input": ["text", "image"]},
                "limit": {"context": 1000000, "output": 2000000},
            }
        }
    },
    "tencent-tokenhub": {
        "models": {
            "deepseek-v4.1-flash": {
                "name": "DeepSeek V4.1 Flash",
                "reasoning": True,
                "reasoning_options": [{"type": "effort", "values": ["low", "high", "max"]}],
                "modalities": {"input": ["text", "image"]},
                "limit": {"context": 1000000, "output": 384000},
            }
        }
    },
    "opencode": {
        "models": {
            "deepseek-v4.1-flash": {
                "name": "Other",
                "reasoning": True,
                "modalities": {"input": ["text"]},
                "limit": {"context": 128000, "output": 128000},
            }
        }
    },
}


class OpenDesignSourceCase(unittest.TestCase):
    def test_maps_public_prices_and_treats_missing_cache_rates_as_zero(self):
        prices = catalog_tool.opendesign_prices(OPENDESIGN_PAYLOAD)
        self.assertEqual(prices["claude-sonnet-5.5"]["cacheWrite"], 2.5)
        self.assertEqual(prices["deepseek-v4.1-flash"]["cacheRead"], 0.006)
        self.assertEqual(prices["deepseek-v4.1-flash"]["cacheWrite"], 0)
        self.assertIsNone(prices["no-price"]["input"])

    def test_merges_models_dev_metadata_by_family_and_normalized_id(self):
        models = catalog_tool.opendesign_models(
            catalog_tool.opendesign_prices(OPENDESIGN_PAYLOAD), OPENDESIGN_DEV_PAYLOAD
        )
        claude = models["claude-sonnet-5.5"]
        self.assertEqual(claude["cost"], {"input": 2, "output": 10, "cacheRead": 0.2, "cacheWrite": 2.5})
        self.assertEqual(claude["efforts"], ["low", "medium", "max"])
        self.assertTrue(claude["vision"])
        self.assertTrue(claude["reasoning"])
        # An advertised output cap wider than the window is clamped.
        self.assertEqual(claude["contextWindow"], 1000000)
        self.assertEqual(claude["maxTokens"], 1000000)

        deepseek = models["deepseek-v4.1-flash"]
        self.assertEqual(deepseek["contextWindow"], 1000000)
        self.assertEqual(deepseek["maxTokens"], 384000)
        self.assertTrue(deepseek["vision"])

    def test_eco_aliases_inherit_the_base_model_metadata(self):
        models = catalog_tool.opendesign_models(
            catalog_tool.opendesign_prices(OPENDESIGN_PAYLOAD), OPENDESIGN_DEV_PAYLOAD
        )
        self.assertEqual(models["deepseek-v4.1-flash-eco"]["contextWindow"], 1000000)
        self.assertEqual(models["deepseek-v4.1-flash-eco"]["maxTokens"], 384000)
        self.assertEqual(models["deepseek-v4.1-flash-eco"]["efforts"], ["low", "high", "max"])

    def test_drops_models_with_no_published_metadata_or_pricing(self):
        models = catalog_tool.opendesign_models(
            catalog_tool.opendesign_prices(OPENDESIGN_PAYLOAD), OPENDESIGN_DEV_PAYLOAD
        )
        self.assertNotIn("unknown-model", models)
        self.assertNotIn("no-price", models)

    def test_keeps_file_metadata_when_models_dev_lacks_a_known_model(self):
        current = {
            "unknown-model": {
                "name": "Known Name",
                "reasoning": True,
                "vision": False,
                "efforts": ["high"],
                "contextWindow": 500000,
                "maxTokens": 64000,
            }
        }
        models = catalog_tool.opendesign_models(
            catalog_tool.opendesign_prices(OPENDESIGN_PAYLOAD),
            OPENDESIGN_DEV_PAYLOAD,
            current=current,
        )
        known = models["unknown-model"]
        self.assertEqual(known["name"], "Known Name")
        self.assertEqual(known["maxTokens"], 64000)
        self.assertEqual(known["cost"]["input"], 1)

    def test_sources_fetches_public_prices_and_models_dev(self):
        seen = []
        payloads = {
            catalog_tool.OPENDESIGN_URL: OPENDESIGN_PAYLOAD,
            catalog_tool.MODELS_DEV_URL: OPENDESIGN_DEV_PAYLOAD,
        }

        def opener(request, timeout=0):
            seen.append(request.full_url)
            return FakeResponse(payloads[request.full_url])

        tmp = _loader.tempdir()
        with mock.patch.object(catalog_tool, "CACHE_DIR", catalog_tool.Path(tmp) / "cache"):
            models = catalog_tool.opendesign_sources(opener=opener)
        self.assertIn(catalog_tool.OPENDESIGN_URL, seen)
        self.assertIn(catalog_tool.MODELS_DEV_URL, seen)
        self.assertIn("claude-sonnet-5.5", models)


if __name__ == "__main__":
    unittest.main()
