# Proposal for cross-version plugin checks

The maintainer approved option 2 on 2026-12-17. See the [report-only trial and promotion criteria](plugin-compatibility-trial.md).

## Decision

1. **Run sample plugins only.** Lowest maintenance. Reuse the [baseline exercises](plugin-compatibility.md) on each PR. A removed API with no sample caller stays invisible.
2. **Combine public contract checks with sample plugins (recommended).** Check declaration compatibility even for unused members, then observe installation and behavior. Start with one Linux worker and a cached baseline. Budget five minutes for contract and consumer checks and ten for host probes per PR. These are targets to measure during a reporting trial. Run the full official corpus, UI and platform matrix nightly and on baseline changes.
3. **Run paired hosts on every PR.** Replay the same workflows against baseline and candidate binaries on every supported platform. Best for distinguishing changed behavior from broken fixtures. Roughly twice the host work per platform plus packaging and nondeterminism costs. Still limited by scenario coverage.

## Recommended design

Pin the upstream stable tag, commit, released SDK tarball and host checksums, plugin source revisions, external lockfiles, compiler, Node and platform. Build the candidate SDK archive and host from the same PR SHA. Cache only by immutable inputs. Record hashes and resolved dependencies. Compare packaged exports and their actual runtime resolution for each documented entry point, including re-exports and conditional types.

Use the baseline audit list, documentation and experimental annotations to classify members and reachable types. A candidate rename to experimental cannot demote an existing stable promise. Check assignments from an old consumer's perspective with strict TypeScript, including callback direction, overloads, optionality, generics and discriminated unions. Test representative old manifests and serialized requests, responses and events against both loaders and codecs. A lost entry point, rejected valid input, required new argument, weakened return guarantee or changed stable default, event ordering or cleanup behavior blocks merge. An independent addition with old behavior preserved passes. Report experimental and distribution-only differences separately, including affected samples. If an experimental change also breaks a stable path, that regression blocks.

Compile unchanged consumers against each packed SDK without workspace aliases. Run both baseline-built bundles and rebuilt plugins on the candidate in fresh data directories. Exercise CLI and RPC, UI actions, disable and reload, settings and database upgrades from seeded baseline state. Check observable results and duplicate registrations. Include a stable-only fixture alongside mixed official plugins. Retain the three mutation cases as controls for the proposed check.

Emit per-symbol and per-scenario evidence with both pins, minimal failing calls and logs. Reproduce failures on the baseline before attributing them. Missing artifacts, unresolved types, baseline failures, timeouts and skipped scenarios are inconclusive and cannot satisfy a required check. Route ambiguous variance, new union variants and mixed experimental failures to a maintainer with the affected contract. Normalize timestamps and generated IDs only. Review behavior outside the corpus manually. Promote the check to required only after agreeing on scope, measuring cost and validating the controls.
