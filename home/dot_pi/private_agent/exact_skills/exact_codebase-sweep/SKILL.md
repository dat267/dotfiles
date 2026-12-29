---
name: codebase-sweep
description: Use for a file-by-file sweep of the codebase or an area, applying the user's chosen action (simplification, dead-code removal, a security or concurrency audit, one specific bug pattern, or the full audit) to every file while keeping a ledger. Do not use for a single diff review or one known bug.
disable-model-invocation: true
---

# Codebase sweep

Apply one or more sweep actions to every file in scope. Confirm each candidate finding first, then repair and verify the confirmed findings or record why one stays open.

A finding is either a **defect** (behavior is wrong) or a **cleanup** (dead code, simplification, design, or another non-defect change).

## Scope

- The default scope is the whole first-party codebase. The user may narrow the files, choose the actions, set a budget, ask for a report-only run (findings recorded, no repairs), or resume a previous run from its ledger or tracker.
- A sweep action is a check applied to every in-scope file. It can be the full audit (every standard lens that applies to the project), one or more standard lenses, or a custom check the user describes. With no action named, run the full audit; otherwise apply only the requested actions.
- Invocation is not permission to push, release, or install dependencies.
- For a sweep that spans many turns, use the harness's long-running tools when available (`set_goal`/`get_goal`, a loop tool, or background tasks) to record the objective, the ledger path, and the remaining work, and to resume after a break. Complete the goal only when every row is settled or the budget runs out.
- When you pick this skill yourself or another skill hands you a finding, limit the sweep to that finding's area and say so. Offer the wider sweep instead of starting it unasked.

## 1. Baseline

- Read the workspace's agent, architecture, contributing, and testing docs (for example `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, `CONTRIBUTING.md`, `docs/`) and its `TODO.md`. Documented structure and planned work are not findings.
- For a defect repair, follow the test-driven-development or systematic-debugging skill when one is available; follow section 4 when neither is available. Cleanups follow section 4's covering-test path.
- Record the working-tree status and the current commit. Never reset, stash, or overwrite someone else's edits.
- If the project pins specs, confirm the pin from its own docs and treat the specs as read-only. If the pin is missing, the specs checkout is dirty, or the pin does not match the docs, say so and claim no parity.
- Run the workspace gate (lint, typecheck, tests) and record pre-existing failures.

## 2. Inventory and sweep

List and count every in-scope file with a command such as `git ls-files`: first-party code, tests, scripts, build and release workflows, and configuration, excluding vendored, generated, and build output.

Keep a coverage ledger in a scratch file outside the repository. Give each in-scope file one row with its status (pending, inspected, unverified, or not applicable with a reason), the actions applied, and the probes tried. Mark a file unverified when you read it but could not settle a probe. Keep full finding records in the ledger as well. Update the ledger as you go and reread it after any break or context summary.

Cover the codebase; do not sample it:

- Split the files into slices by component, each small enough to read in full. Order slices by risk, highest risk first: trust boundaries, persistence, cancellation and shutdown, and churn hotspots; then slices containing files touched by past fixes or recent changes. A larger codebase means more slices, not lighter reading.
- Mark a row inspected only after you have read the whole file and applied every requested action that applies to it. A search hit, listing, outline, analyzer warning, or partial read is not inspection. Trace values through callers, callees, and error paths.
- Stop only when all rows are inspected, unverified, or marked not applicable, or when the budget runs out. Finding a few bugs or a clean-looking area is not a reason to stop.
- When the budget runs out, say so and leave the remaining rows pending. If a later run finds the ledger gone, redo the inventory and treat every file as pending; do not record findings already in the tracker a second time.

### Standard lenses

A full audit uses every lens that applies to the project. A focused sweep uses only the lenses the user names.

1. **Parity** (only when the project ports or mirrors specs): compare observable behavior with the matching spec: defaults, null and empty handling, language semantics such as truthiness and encoding, errors, path and URL rules, serialized bytes and key order, and persistence round-trips. Check documented divergences first. A difference alone is not a bug, and a bug the specs share is not a parity finding.
2. **Logic:** state machines and invariants, boundaries, ordering, stale snapshots, retry and recovery, partial I/O, cleanup, cancellation, and error propagation. Consider malformed input only when it can cross a production boundary.
3. **Concurrency:** name the owner of each piece of shared state, and trace locks and lock order, reentrancy, admission bounds, handoffs, shutdown draining, and lifetimes. Prove a bad interleaving is feasible; a mutex or a thread is not suspicious by itself.
4. **Security:** name the attacker, input, trust boundary, and asset. Trace path traversal and symlinks, command injection, credential leaks, token validation, redirects and SSRF, untrusted plugin or provider data, file permissions, terminal control injection, resource exhaustion, and download integrity. Account for capabilities the user granted on purpose. Use synthetic secrets, local servers, and disposable directories; never exploit real systems or print real credentials.
5. **Performance:** loops that scale with input, repeated scans and copies, allocation growth, I/O under locks, unbounded queues, and render or stream paths. Require a measured baseline, an allocation test, or a reproducible stall; looking expensive is not a bottleneck. Add no speculative caches, workers, or fast paths.
6. **Design:** one concept spread across many small modules, interfaces as complex as their implementations, and pure functions extracted for tests while the bugs live in the call sites. Apply the deletion test: does deleting the module concentrate complexity (it did real work) or just move it (it was shallow)? Name the seam where behavior can vary without touching callers. Design findings are cleanups; do not refactor them without the user's agreement.
7. **Dead code:** unreachable branches; unused functions, parameters, imports, options, and files; flags or fallbacks no supported configuration takes. Before calling code dead, rule out dynamic dispatch, reflection, string lookups, entry points in build, package, or CI files, config registrations, plugin and hook interfaces, platform and version guards, and callers outside the repository. Code only its own tests use is dead, and those tests go with it. Exported or documented API is a public contract even with no caller in the repository.
8. **Simplicity:** code longer or more indirect than it needs to be: duplicated logic, a hand-rolled copy of a library function or an existing helper, layers, options, or generality nothing uses, checks for impossible states, and tangled control flow. Name the simpler version and why it behaves the same. Stay inside one module and its interface; moving boundaries is a design finding. The rewrite must be shorter, remove a concept, or remove a way to get it wrong; taste is not a finding.

### Custom actions

When the user names an action not in the standard list (a specific bug pattern, an API migration, a deprecation, a style or consistency rule), define one probe with three parts and apply it to every row: what to look for, how to confirm a hit, and what must not change. Confirm the rule with the user or the workspace docs before treating a hit as a finding; if the rule is ambiguous, record the row unverified and ask. Apply the confirm, record, and repair rules in sections 3 and 4.

### Missed-finding checks

Run these checks when the sweep includes logic, concurrency, or security; skip them for pure cleanup sweeps.

- List untrusted entry points (arguments, files, network, environment, plugin data) and dangerous sinks (process execution, file writes, deserialization, credentials, queries), and trace each reachable pair. An untraced pair is unverified.
- Before inspecting an area, write down two or three ways it could be wrong, and try to falsify each.
- At each boundary, check for empty and nil values, error paths, timeout, cancellation, partial writes, permission denied, offline and retry behavior, malformed and oversized input, concurrent mutation, and restart and replay.
- Look for branches the tests do not assert on, and inspect those branches by hand. A test gap is a verification gap, not a defect.

## 3. Confirm and record

For each defect candidate, establish a reachable scenario, the actual result, the expected result, and the user impact. Name the authority for the expected result: the workspace's contract, pinned specs, or the rule the user gave, not preference. Minimize the case and add a matching control: the same case where the expected behavior holds. Reject scenarios that rely on impossible internal state, documented divergences, or unsupported features. A candidate you cannot reproduce stays unconfirmed and gets no patch. Count one root cause as one finding, however many call sites reach it.

Cleanups need no failing case. To confirm dead code, record every reach path you ruled out and the search that ruled it out; if any path is left open, it stays unconfirmed and is not deleted. To confirm a simplification, show the simpler version and the tests that pin the behavior both versions share. Give cleanups low severity unless they hide a bug, which makes them a logic finding.

Before editing production code, add every confirmed finding to the workspace's unfinished-work list:

- Use one line per defect: the ID, severity, affected path, and concrete failure, readable without the full record. Group cleanups into one line per area. Place each line under the priority its impact warrants. If the workspace has no such list, report the findings and ask before creating a file.
- Preserve existing entries and do not duplicate them. Do not create a separate findings file; it duplicates the tracker and drifts.

Keep the full record of every finding in the ledger, in this form:

```markdown
<ID>: <severity> <concrete failure>
- Category and affected paths or functions:
- Scenario, expected and actual behavior, and impact:
- Evidence: replay command, decisive output, matching control:
- Authority: spec file and function, or a local invariant:
- Root cause:
- Repair plan: regression test, minimal change, affected callers and platforms:
- Verification: focused test and applicable gates:
```

For a cleanup, the scenario names the code and its cost to the reader, the evidence lists the reach paths ruled out or the simpler version, and the repair plan names the covering tests.

Prioritize by reachable impact, not warning count, and keep IDs stable while a finding is open. A finding left open, or a repair that gets blocked or fails verification, stays on the tracker; keep its full record in the ledger. A report-only run stops here.

## 4. Repair

Repair ordinary findings without asking permission. Ask first when a repair would change behavior the docs record as a deliberate divergence, a public contract, or a trust policy, or needs a destructive action; record the finding as blocked and note the decision needed. Deleting tracked dead code is not destructive, since history restores it.

For each finding, in priority order:

1. For a defect, add the smallest regression test that exercises the behavior through a public boundary, and watch it fail for the intended reason before touching production code. A compile error or broken harness does not count. For a concurrency defect, use controlled handshakes, not sleeps. For a performance defect, keep the pre-change measurement and prefer a stable check over a wall-clock threshold.
2. For a cleanup, first make sure tests cover the behavior the change must keep; add a test that passes on the current code when they do not cover it.
3. Change only what the evidence demands. Preserve documented invariants, byte and wire formats, ownership boundaries, and platform behavior. Touch nothing outside the finding, and never weaken a test to make it pass. A simplification leaves its covering tests unchanged.
4. Run the new test for a defect, or the covering tests for a cleanup, and watch them pass; then run the nearby tests. For a defect, also run the matching controls and confirm the original reproduction is resolved. Confirm no intended behavior was lost.
5. Update the docs that own the changed fact: `TODO.md` for remaining work, `ARCHITECTURE.md` for structure, `AGENTS.md` for conventions, `README.md` for usage. Remove a tracker line only after its repair is verified. Do not erase unrelated or blocked work.
6. Commit each finished piece before starting the next: a regression test plus its fix, a deletion or simplification plus any covering test, or one coherent docs change. Check status and diff so the commit holds only that piece, follow the workspace's commit convention, and state the verification you ran. Never commit a red test, a half-applied repair, or unverified work; leave it uncommitted, say which check failed, and revert it or set it aside. If the workspace reserves commits for the user, stage the piece and say so.

## 5. Hand off

- Run the focused tests, the affected tests, and the workspace gate. Never hide a failure or claim a check you did not run.
- Inspect the diff and new files for scope, secrets, unrelated edits, and whitespace errors.
- Report each fixed finding in one line, and the full record of each open finding because the ledger may not outlive the run. Include the verification you ran and any action the user must take.
- Report coverage: files inspected out of the total, unverified files and their open probes, what remains, and the ledger's path. Do not call the sweep complete while any row is pending.
- Say plainly that static analysis and passing tests cannot prove the absence of bugs, vulnerabilities, or races.
