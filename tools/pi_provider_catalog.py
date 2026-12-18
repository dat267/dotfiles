#!/usr/bin/env python3
"""pi_provider_catalog: sync the provider catalogs against their sources.

Three extensions in exact_providers keep a static model catalog:

  hyper        GET https://hyper.charm.land/v1/models publishes every data
               field the catalog needs (context window, output cap, effort
               levels, vision flag, rates). Nothing else is needed.
  commandcode  GET https://api.commandcode.ai/provider/v1/models publishes the
               id list and context windows only: no rates, no effort levels, no
               vision flag. Those come from two secondary sources, in order:
               the CLI's own bundled catalog (command-code dist, which also
               carries the reasoning effort levels) then models.dev.
  opendesign   GET https://amr-api.open-design.ai/api/v1/public/model-prices
               publishes the served ids and rates without auth; models.dev
               fills limits, vision flags and effort levels. Models are
               plan-gated, so there is no exclusion set.

All sources are merged into the same compact record the catalogs store, and
data fields are rewritten from them. Display names and model selection stay
curated: names are kept from the file, and ids in the file keep their order
while new ids are appended.

Effort vocabulary: models.dev and the command-code bundle also offer "off",
"none", and "minimal", which the compact entries cannot express. They are
dropped, and an entry whose remaining list is empty gets no level map.

Modes:
    --check    report drift and exit 1 if any, change nothing
    (default)  rewrite the CATALOG arrays in place, then print what changed

Run from the repo root (or pass --file). Sources are fetched; pass --offline to
read cached copies from $XDG_CACHE_HOME/pi_provider_catalog instead.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PROVIDERS = REPO / "home/dot_pi/private_agent/exact_extensions/exact_providers"
AUTH_PATH = Path("~/.pi/agent/auth.json").expanduser()
CACHE_DIR = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "pi_provider_catalog"
TIMEOUT = 30
USER_AGENT = "pi-provider-catalog/1.0"

HYPER_URL = "https://hyper.charm.land/v1/models"
COMMANDCODE_URL = "https://api.commandcode.ai/provider/v1/models"
OPENDESIGN_URL = "https://amr-api.open-design.ai/api/v1/public/model-prices"
MODELS_DEV_URL = "https://models.dev/api.json"


def find_commandcode_cli():
    """The installed command-code bundle, located from the binary on PATH."""
    found = shutil.which("command-code")
    if not found:
        return None
    cli = Path(found).resolve().parent / "cli.mjs"
    return cli if cli.is_file() else None

# Effort levels the compact catalogs can express, in canonical order. "off",
# "none", and "minimal" map onto pi's own levels and are dropped.
EFFORTS = ("low", "medium", "high", "xhigh", "max")

# Two compact-entry spellings: hyper writes contextWindow and maxTokens on one
# line, commandcode writes efforts on a line of its own and allows entries with
# no efforts at all.
ENTRY_RE = re.compile(
    r"\t\{\n"
    r'\t\tid: "([^"]+)",\s*name: "([^"]+)",\s*reasoning: (true|false)'
    r"(?:,\s*vision: (true|false))?,\n"
    r"(?:\t\tefforts: \[([^\]]*)\],\n)?"
    r"\t\tcost: \{ input: ([\d.]+), output: ([\d.]+),"
    r" cacheRead: ([\d.]+), cacheWrite: ([\d.]+) \},\n"
    r"\t\tcontextWindow: ([\d_]+), maxTokens: ([\d_]+),\n"
    r"\t\},\n?"
)
CATALOG_RE = re.compile(r"(const CATALOG: CompactEntry\[\] = \[\n)(.*?)(\n\];)", re.S)
# The ids a catalog excludes from its own build: a served model listed here is a
# curation decision (plan-gated, or dominated by a kept model), not drift.
EXCLUDED_RE = re.compile(r"const EXCLUDED_IDS = new Set\(\[(.*?)\]\)", re.S)
DOMINATED_RE = re.compile(r"export const (?:UNAVAILABLE|DOMINATED)_IDS = new Set\(\[(.*?)\]\)", re.S)


def ts_number(value, underscores=False):
    """Catalog-style literal: integral floats print bare, limits get underscores."""
    number = float(value)
    if underscores:
        return f"{int(number):,}".replace(",", "_")
    return str(int(number)) if number.is_integer() else repr(number)


def emit_entry(entry):
    """One compact entry block, in the catalog's own style."""
    head = f'\t\tid: "{entry["id"]}", name: "{entry["name"]}", reasoning: {str(entry["reasoning"]).lower()}'
    if entry["vision"]:
        head += ", vision: true"
    block = "\t{\n" + head + ",\n"
    if entry["efforts"]:
        block += "\t\tefforts: [" + ", ".join(f'"{e}"' for e in entry["efforts"]) + "],\n"
    cost = ", ".join(
        f"{field}: {ts_number(entry['cost'][field])}"
        for field in ("input", "output", "cacheRead", "cacheWrite")
    )
    block += f"\t\tcost: {{ {cost} }},\n"
    block += (
        f"\t\tcontextWindow: {ts_number(entry['contextWindow'], underscores=True)},"
        f" maxTokens: {ts_number(entry['maxTokens'], underscores=True)},\n"
        "\t},\n"
    )
    return block


def curated_out(source):
    """Ids the catalog deliberately excludes, so appends never resurrect them."""
    ids = set()
    for pattern in (EXCLUDED_RE, DOMINATED_RE):
        for block in pattern.finditer(source):
            ids.update(re.findall(r'"([^"]+)"', block.group(1)))
    return ids


def parse_entries(source):
    """Parse the compact entries out of a catalog.ts source, in file order."""
    match = CATALOG_RE.search(source)
    if not match:
        raise ValueError("no `const CATALOG: CompactEntry[] = [...]` array found")
    entries = []
    for m in ENTRY_RE.finditer(match.group(2)):
        entries.append({
            "id": m.group(1),
            "name": m.group(2),
            "reasoning": m.group(3) == "true",
            "vision": m.group(4) == "true",
            "efforts": [e.strip(' "') for e in (m.group(5) or "").split(",") if e.strip()],
            "cost": {
                "input": float(m.group(6)),
                "output": float(m.group(7)),
                "cacheRead": float(m.group(8)),
                "cacheWrite": float(m.group(9)),
            },
            "contextWindow": int(m.group(10).replace("_", "")),
            "maxTokens": int(m.group(11).replace("_", "")),
        })
    if not entries:
        raise ValueError("no compact entries parsed from the CATALOG array")
    return entries


def fetch_json(url, headers=None, opener=None):
    """GET a JSON document. Raises on transport and parse failure."""
    open_url = opener or urllib.request.urlopen
    # Command Code answers 403 to the default Python-urllib agent.
    request = urllib.request.Request(
        url, headers={"Accept": "application/json", "User-Agent": USER_AGENT, **(headers or {})}
    )
    with open_url(request, timeout=TIMEOUT) as response:
        return json.loads(response.read().decode("utf-8"))


def read_api_key(auth_path=AUTH_PATH, provider="commandcode"):
    """The provider's API key from auth.json, or None."""
    try:
        auth = json.loads(Path(auth_path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    key = (auth.get(provider) or {}).get("key")
    return key or None


# --- hyper ---------------------------------------------------------------

def hyper_models(payload):
    """id -> normalized record from a hyper /v1/models response."""
    models = {}
    for raw in payload.get("data", []):
        mid = raw.get("id")
        if not isinstance(mid, str) or not mid:
            continue
        pricing = raw.get("pricing") or {}
        efforts = [
            level.get("value")
            for level in (raw.get("reasoning") or {}).get("effort_levels") or []
            if isinstance(level, dict)
        ]
        models[mid] = {
            "id": mid,
            "name": raw.get("display_name") or mid,
            "contextWindow": raw.get("context_window"),
            "maxTokens": raw.get("max_output_tokens"),
            "vision": bool((raw.get("capabilities") or {}).get("vision")),
            "efforts": [e for e in efforts if e in EFFORTS],
            "cost": {
                "input": pricing.get("input"),
                "output": pricing.get("output"),
                "cacheRead": pricing.get("cache_hit"),
                "cacheWrite": pricing.get("cache_create"),
            },
        }
        # A model the API publishes effort levels for is a reasoning model.
        models[mid]["reasoning"] = bool(models[mid]["efforts"])
    return models


# --- commandcode ---------------------------------------------------------

def commandcode_contexts(payload):
    """id -> context window, in the order the API serves them."""
    contexts = {}
    for raw in payload.get("data", []):
        mid = raw.get("id")
        if isinstance(mid, str) and mid:
            contexts[mid] = raw.get("context_length")
    return contexts


def commandcode_cli_models(source):
    """id -> record from the command-code bundle's embedded catalog.

    The bundle carries the same records `/model` prints, including the
    reasoning effort levels and rates that the HTTP API leaves out.
    """
    models = {}
    for match in re.finditer(r"\{aliases:\[[^\]]*\]", source):
        start = match.start()
        end = re.search(r"zdr:!(?:0|1)\}", source[start:])
        if not end:
            continue
        window = source[start : start + end.end()]
        mid = re.search(r',id:"([^"]+)"', window)
        if not mid:
            continue
        efforts = re.search(r"reasoningEfforts:(null|\[[^\]]*\])", window)
        modalities = re.search(r"inputModalities:\[([^\]]*)\]", window)
        pricing = re.search(r"pricing:\{([^}]*)\}", window)
        label = re.search(r'display:\{[^}]*label:"([^"]*)"', window)
        rates = dict(re.findall(r"(\w+):([\d.]+)", pricing.group(1))) if pricing else {}
        models[mid.group(1)] = {
            "name": label.group(1) if label else mid.group(1),
            "efforts": [] if not efforts or efforts.group(1) == "null"
            else [e for e in re.findall(r'"([^"]+)"', efforts.group(1)) if e in EFFORTS],
            "vision": bool(modalities and '"image"' in modalities.group(1)),
            "cost": {
                "input": _float(rates.get("inputCost")),
                "output": _float(rates.get("outputCost")),
                "cacheRead": _float(rates.get("cacheReadCost")),
                "cacheWrite": _float(rates.get("cacheWriteCost")),
            },
        }
    return models


def models_dev_models(payload, provider):
    """id -> record from models.dev's block for one provider."""
    models = {}
    for mid, raw in ((payload.get(provider) or {}).get("models") or {}).items():
        cost = raw.get("cost") or {}
        efforts = []
        for option in raw.get("reasoning_options") or []:
            if option.get("type") == "effort":
                efforts += option.get("values") or []
        modalities = (raw.get("modalities") or {}).get("input") or []
        models[mid] = {
            "name": raw.get("name") or mid,
            "contextWindow": (raw.get("limit") or {}).get("context"),
            "maxTokens": (raw.get("limit") or {}).get("output"),
            "vision": "image" in modalities,
            "efforts": [e for e in efforts if e in EFFORTS],
            "cost": {
                "input": cost.get("input"),
                "output": cost.get("output"),
                "cacheRead": cost.get("cache_read"),
                "cacheWrite": cost.get("cache_write"),
            },
        }
    return models


def _float(value):
    return None if value is None else float(value)


def merge_commandcode(contexts, cli_models, dev_models, current=None):
    """Merge the three commandcode sources into normalized records.

    The HTTP API decides the id list and the context window. The bundle decides
    effort levels first, then models.dev; vision and rate fields fill from the
    bundle and fall back to models.dev per field. A model no source prices keeps
    `None` costs, and the caller skips it rather than writing a guess.

    `current` is the entry already in the file: its output cap is kept when no
    source publishes one, because defaulting to the whole window would claim a
    limit neither provider advertises.
    """
    cli_lower = {k.lower(): v for k, v in cli_models.items()}
    dev_lower = {k.lower(): v for k, v in dev_models.items()}
    merged = {}
    for mid, context_window in contexts.items():
        key = mid.lower()
        cli, dev = cli_lower.get(key), dev_lower.get(key)
        efforts = (cli or {}).get("efforts") or (dev or {}).get("efforts") or []
        vision = (cli["vision"] if cli else None)
        if vision is None:
            vision = (dev or {}).get("vision", False)
        cost = dict((cli or {}).get("cost") or {})
        for field in ("input", "output", "cacheRead", "cacheWrite"):
            if cost.get(field) is None:
                cost[field] = ((dev or {}).get("cost") or {}).get(field)
        # Neither provider publishes a cache-write rate; the catalogs record 0.
        if cost.get("cacheWrite") is None:
            cost["cacheWrite"] = 0.0
        # An advertised output cap above the window means "no cap": pi requires
        # maxTokens <= contextWindow, so clamp instead of trusting the number.
        output_cap = (
            (dev or {}).get("maxTokens")
            or ((current or {}).get(mid) or {}).get("maxTokens")
            or context_window
        )
        max_tokens = min(output_cap, context_window) if context_window else output_cap
        merged[mid] = {
            "id": mid,
            "name": (cli or {}).get("name") or (dev or {}).get("name") or mid,
            "reasoning": True,
            "vision": bool(vision),
            "efforts": efforts,
            "cost": cost,
            "contextWindow": context_window,
            "maxTokens": max_tokens,
        }
    return merged


# --- reporting ------------------------------------------------------------

def diff_catalog(source, models):
    """Field-level drift between a catalog source and the source records."""
    entries = parse_entries(source)
    changes = []
    curated = curated_out(source)
    unpriced = {mid for mid, model in models.items() if model["cost"]["input"] is None}
    for old in entries:
        new = models.get(old["id"])
        if new is None or old["id"] in unpriced:
            continue
        for field in ("reasoning", "vision", "efforts", "contextWindow", "maxTokens"):
            if old[field] != new[field]:
                changes.append({"id": old["id"], "field": field, "old": old[field], "new": new[field]})
        for field in ("input", "output", "cacheRead", "cacheWrite"):
            if old["cost"][field] != new["cost"][field]:
                changes.append({
                    "id": old["id"], "field": f"cost.{field}",
                    "old": old["cost"][field], "new": new["cost"][field],
                })
    known = {e["id"] for e in entries}
    return {
        "changes": changes,
        "missing": [e["id"] for e in entries if e["id"] not in models],
        "api_only": [
            mid for mid in models
            if mid not in known and mid not in unpriced and mid not in curated
        ],
        "unpriced": sorted(unpriced),
    }


def regenerate(source, models, append=True, curated=None):
    """Rewrite the CATALOG array from the source records.

    Curated order and display names are preserved: every parsed entry is
    re-emitted with its own name and the source's data, and an id the source no
    longer serves is dropped. Ids the source serves but the file lacks are
    appended in source order when `append` is set, unless `curated` names them.
    """
    match = CATALOG_RE.search(source)
    if not match:
        raise ValueError("no `const CATALOG: CompactEntry[] = [...]` array found")
    body = match.group(2)
    blocks = []
    seen = set()
    pos = 0
    for entry_match in ENTRY_RE.finditer(body):
        gap = body[pos : entry_match.start()]
        if gap.strip():
            raise ValueError(f"unrecognized content in CATALOG array: {gap[:60]!r}")
        mid = entry_match.group(1)
        pos = entry_match.end()
        if mid in seen:
            raise ValueError(f"duplicate entry: {mid}")
        seen.add(mid)
        model = models.get(mid)
        if model is None:
            continue
        if model["cost"]["input"] is None:
            # No source prices it: keep the entry as written rather than emit a
            # guess, and report it from diff_catalog.
            blocks.append(entry_match.group(0).rstrip("\n"))
            continue
        entry = dict(model)
        entry["name"] = entry_match.group(2)
        blocks.append(emit_entry(entry).rstrip("\n"))
    tail = body[pos:]
    if tail.strip():
        raise ValueError(f"unrecognized content in CATALOG array: {tail[:60]!r}")
    # The array closes on the line after the last entry; trailing whitespace is
    # layout, not content.
    tail = "\n"
    if append:
        curated = curated or set()
        for mid, model in models.items():
            if mid in seen or mid in curated or model["cost"]["input"] is None:
                continue
            blocks.append(emit_entry(model).rstrip("\n"))
    if not blocks:
        raise ValueError("no compact entries parsed from the CATALOG array")
    # Keep a blank line between the opening bracket and the first entry, as
    # the catalogs are written.
    body_lead = "\n" if body.startswith("\n") else ""
    trailer = "" if blocks[-1].endswith(",") else ","
    # group(3) supplies the newline before "];"; adding another left a blank line.
    return (
        source[: match.start(2)] + body_lead + "\n".join(blocks[:-1])
        + "\n" + blocks[-1] + trailer + source[match.end(2) :]
    )


def format_report(name, report):
    """One line per drift, plus the ids only one side has."""
    lines = []
    for change in report["changes"]:
        lines.append(f"  {name} {change['id']}: {change['field']} {change['old']!r} -> {change['new']!r}")
    for mid in report["missing"]:
        lines.append(f"  {name} {mid}: no longer served, dropped from the catalog")
    if report["api_only"]:
        lines.append(f"  {name} not in the catalog (appended on write): " + ", ".join(report["api_only"]))
    if report["unpriced"]:
        lines.append("  no pricing in any source (left out until priced): " + ", ".join(report["unpriced"]))
    return lines


# --- provider setup -------------------------------------------------------

def hyper_sources(opener=None, offline=False):
    """models map for hyper, from its own API."""
    payload = _cached(HYPER_URL, offline, opener)
    return hyper_models(payload)


# --- opendesign ----------------------------------------------------------

# OpenDesign's public ids use dotted versions; models.dev keys use hyphens.
OPENDESIGN_ALIASES = {
    "deepseek-v4.1-flash-eco": "deepseek-v4.1-flash",
    "deepseek-v4.1-flash-eco-1214": "deepseek-v4.1-flash",
}
# Provider blocks in models.dev to try first for a model family, so metadata
# comes from the vendor rather than an arbitrary gateway block.
OPENDESIGN_FAMILY_PROVIDERS = (
    ("claude-", "anthropic"),
    ("gpt-", "openai"),
    ("deepseek-", "deepseek"),
    ("gemini-", "google"),
    ("glm-", "zai"),
    ("grok-", "xai"),
    ("kimi-", "moonshotai"),
    ("mimo-", "xiaomi"),
    ("minimax-", "minimax"),
    ("muse-", "meta"),
    ("qwen", "alibaba"),
    ("hy4", "tencent-tokenhub"),
)
OPENDESIGN_PROVIDER_ORDER = (
    "anthropic", "openai", "deepseek", "google", "zai", "xai",
    "moonshotai", "xiaomi", "minimax", "meta", "alibaba",
    "tencent-tokenhub", "tencent-token-plan", "zhipuai", "opencode",
    "opencode-go", "hyper",
)


def _dev_norm(mid):
    return re.sub(r"[^a-z0-9]+", "", mid.lower())


def _dev_record(raw):
    efforts = []
    for option in raw.get("reasoning_options") or []:
        if option.get("type") == "effort":
            efforts += option.get("values") or []
    modalities = (raw.get("modalities") or {}).get("input") or []
    limit = raw.get("limit") or {}
    return {
        "name": raw.get("name"),
        "reasoning": raw.get("reasoning"),
        "contextWindow": limit.get("context"),
        "maxTokens": limit.get("output"),
        "vision": "image" in modalities,
        "efforts": [e for e in EFFORTS if e in efforts],
    }


def opendesign_prices(payload):
    """model -> rates from OpenDesign's public model-prices response."""
    prices = {}
    for raw in payload.get("data", []):
        mid = raw.get("model")
        if not isinstance(mid, str) or not mid:
            continue
        pricing = raw.get("pricing") or {}
        prices[mid] = {
            "input": _float(pricing.get("input")),
            "output": _float(pricing.get("output")),
            "cacheRead": _float(pricing.get("cacheRead")) or 0.0,
            "cacheWrite": _float(pricing.get("cacheWrite")) or 0.0,
        }
    return prices


def opendesign_models(prices, dev_payload, current=None):
    """Merge OpenDesign's public rates with models.dev metadata."""
    index = {}
    for provider, block in (dev_payload or {}).items():
        for mid, raw in ((block or {}).get("models") or {}).items():
            index.setdefault(_dev_norm(mid), []).append((provider, raw))

    def resolve(mid):
        candidates = [mid]
        seen = {mid}
        key = mid
        while True:
            nxt = OPENDESIGN_ALIASES.get(key)
            if nxt is None:
                nxt = re.sub(r"-(?:eco|1214|eco-1214)$", "", key)
                if nxt == key:
                    break
            if nxt in seen:
                break
            seen.add(nxt)
            candidates.append(nxt)
            key = nxt
        family = next((name for prefix, name in OPENDESIGN_FAMILY_PROVIDERS
                       if mid.startswith(prefix)), None)
        for candidate in candidates:
            hits = index.get(_dev_norm(candidate))
            if not hits:
                continue
            if family:
                for provider, raw in hits:
                    if provider == family:
                        return raw
            for preferred in OPENDESIGN_PROVIDER_ORDER:
                for provider, raw in hits:
                    if provider == preferred:
                        return raw
            return hits[0][1]
        return None

    merged = {}
    current = current or {}
    for mid, cost in prices.items():
        if cost.get("input") is None:
            continue
        raw = resolve(mid)
        if raw is None:
            old = current.get(mid)
            if old is None:
                continue
            meta = {
                "name": old["name"],
                "reasoning": old["reasoning"],
                "contextWindow": old["contextWindow"],
                "maxTokens": old["maxTokens"],
                "vision": old["vision"],
                "efforts": old["efforts"],
            }
        else:
            meta = _dev_record(raw)
        context_window = meta["contextWindow"]
        output_cap = meta["maxTokens"] or (current.get(mid) or {}).get("maxTokens") or context_window
        max_tokens = min(output_cap, context_window) if context_window else output_cap
        if not context_window or not max_tokens:
            continue
        reasoning = meta["reasoning"]
        if reasoning is None:
            reasoning = bool(meta["efforts"])
        merged[mid] = {
            "id": mid,
            "name": meta["name"] or mid,
            "reasoning": bool(reasoning),
            "vision": bool(meta["vision"]),
            "efforts": meta["efforts"],
            "cost": cost,
            "contextWindow": context_window,
            "maxTokens": max_tokens,
        }
    return merged


def commandcode_sources(opener=None, offline=False, current=None):
    """models map for commandcode, from the API, the bundle, and models.dev."""
    payload = _cached(COMMANDCODE_URL, offline, opener,
                     headers=_bearer(read_api_key()))
    contexts = commandcode_contexts(payload)
    cli_models = {}
    cli_path = find_commandcode_cli()
    if cli_path:
        try:
            cli_source = cli_path.read_text(encoding="utf-8", errors="replace")
            cli_models = commandcode_cli_models(cli_source)
        except OSError:
            pass
    dev = models_dev_models(_cached(MODELS_DEV_URL, offline, opener), "commandcode")
    return merge_commandcode(contexts, cli_models, dev, current)


def opendesign_sources(opener=None, offline=False, current=None):
    """models map for opendesign, from public prices and models.dev."""
    prices = opendesign_prices(_cached(OPENDESIGN_URL, offline, opener))
    dev_payload = _cached(MODELS_DEV_URL, offline, opener)
    return opendesign_models(prices, dev_payload, current)


def _bearer(key):
    return {"Authorization": f"Bearer {key}"} if key else {}


def _cached(url, offline, opener=None, headers=None):
    """Fetch a JSON document, or read the cached copy with --offline."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache = CACHE_DIR / (re.sub(r"[^a-z0-9]+", "-", url.lower()).strip("-") + ".json")
    if offline:
        return json.loads(cache.read_text(encoding="utf-8"))
    payload = fetch_json(url, headers=headers, opener=opener)
    cache.write_text(json.dumps(payload), encoding="utf-8")
    return payload


PROVIDER_SOURCES = {
    "hyper": (HYPER_URL, hyper_sources),
    "commandcode": (COMMANDCODE_URL, commandcode_sources),
    "opendesign": (OPENDESIGN_URL, opendesign_sources),
}


def main(argv=None, opener=None):
    parser = argparse.ArgumentParser(
        description="Sync the pi provider model catalogs against their sources",
    )
    parser.add_argument("provider", nargs="*", choices=sorted(PROVIDER_SOURCES),
                        help="providers to sync (default: all)")
    parser.add_argument("--check", action="store_true",
                        help="report drift, write nothing, exit 1 on drift")
    parser.add_argument("--offline", action="store_true",
                        help=f"read cached responses from {CACHE_DIR}")
    parser.add_argument("--no-append", action="store_true",
                        help="refresh existing entries only, never add a served model")
    args = parser.parse_args(argv)

    names = args.provider or sorted(PROVIDER_SOURCES)
    drift = 0
    for name in names:
        target = PROVIDERS / name / "catalog.ts"
        try:
            source = target.read_text(encoding="utf-8")
        except OSError as error:
            print(f"cannot read {target}: {error}", file=sys.stderr)
            return 1
        try:
            current = {entry["id"]: entry for entry in parse_entries(source)}
            try:
                models = PROVIDER_SOURCES[name][1](
                    opener=opener, offline=args.offline, current=current
                )
            except TypeError:
                # hyper publishes every field it needs; it takes no `current`.
                models = PROVIDER_SOURCES[name][1](opener=opener, offline=args.offline)
        except (urllib.error.URLError, OSError, ValueError) as error:
            print(f"{name}: fetching failed: {error}", file=sys.stderr)
            return 1
        try:
            report = diff_catalog(source, models)
        except ValueError as error:
            print(f"{target}: {error}", file=sys.stderr)
            return 1
        lines = format_report(name, report)
        if args.check:
            if report["changes"] or report["missing"] or report["api_only"]:
                drift += 1
                print(f"{name}: drift")
                for line in lines:
                    print(line)
            else:
                print(f"{name}: in sync with its sources")
                for line in lines:
                    print(line)
            continue
        updated = regenerate(
            source, models, append=not args.no_append, curated=curated_out(source)
        )
        if updated != source:
            target.write_text(updated, encoding="utf-8")
            print(f"{name}: wrote {len(parse_entries(updated))} entries to {target}")
        else:
            print(f"{name}: already in sync")
        for line in lines:
            print(line)
    return 1 if drift else 0


if __name__ == "__main__":
    sys.exit(main())
