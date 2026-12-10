# V1.61 D7-A integration audit

Baseline V1.60.0 and D7-A1 (CI #1805). Scope: existing voice scripts, adapters, Dashboard bridges and markup, not a penetration test or a full performance benchmark.

## Findings and corrections
- D7-A1 binds confirmation to the original card, checks wall/monotonic deadlines, settles response exceptions, and revalidates Weather speech.
- D7-A2 adds Memo checklist-save/busy navigation guards, checks Weather refresh snapshot identity, bounds Traffic screen output to the Router limit with explicit omissions, stops Assistant polling in hidden documents, handles retained open modal on bfcache restore, and bounds reveal listeners if hidden event is missing.
- Clarify speech service disclosure: Assistant's local-only setting is TTS only; GPT retains its existing explicit microphone click path and displays a browser-service disclosure in its tooltip. No change to GPT sending/attachment behavior.
- Router uses closed intent/target registry and frozen typed requests, never raw commands as API actions or selectors. Answers are plain text. The three adapters reuse owner-scoped Widget reads and existing CSRF/scheduler/cooldown. No new API, database, AI model call, audio file storage, transcript history, automatic speech, or emergency notification. Server authentication is not replaced by client checks.
- Audio lease is page-local, not cross-tab; browser vendor processing/permissions remain external. Browser-native speech may finish after the data deadline once explicitly started; answers state acquisition time, and starting speech requires current data. Traffic/Disaster partial, stale, unknown and link-only information must not imply safety/normal service. No actual provider or microphone test in the runtime fixtures.
- Existing 250ms Assistant UI state poll is foreground/open only. No measured CPU/heap improvement claimed; no redesign of existing Widget auto-refresh. Scope of draft guards is known Memo/Mail/GPT and selected mutations; other transient state protected by confirmation, not exhaustive autosave.

D7-B: full release-candidate regression, real browser matrix, packaging/security gates and explicit real-environment approval remain separate. Do not claim provider availability or complete security based on CI alone.

## D7-B exit and D8 entry

Baseline: CI #1820, HEAD eafa463ac94e39bb7566889e73e4f343d9140324, V1.60.0 base e4b83c7b20d9005989a1516604d70af677bf32d8. All seven core jobs passed. Each source PHP matrix (8.1/8.3/8.4) ran 716 voice assertions. Chromium ran all 16 voice configurations, 296 readability, 286 account settings and 240 current Settings checks. The drawer fixture warnings were resolved. MariaDB ran all six additional scripts with 26 reported checks, zero failure/skip, plus migrations 037–039, synthetic upgrade/rollback, credential rotation and restore. Runtime and Complete Source previews, exact voice payload/test boundaries, private-state rejection, dependency audit and extracted PHP 8.3 Runtime passed. Apache verified dashboard-only microphone opt-in and other endpoints' denial.

D7-B3 fixes were limited to browser fixtures/CI. D7-B5 added package payload and isolated non-publishable preview checks. D7-B6 added current Settings coverage and repaired six legacy SQL fixtures to use isolated clients and actual Migration 033 before 034. No application behavior, schema, migration SQL or dependency changes in those corrections. Historical Python Playwright Article Actions and Settings still skip in the PHP regression matrix; current Settings browser and individual Article contracts cover related behavior but do not constitute an exact replay of the old Article integration scenario.

D8 requires a new exact-head PR CI including generic final package dry run, then exact-main CI and verified Release artifacts. D7-B evidence does not certify new version metadata or publication. Real hardware, browser-native services, actual hosting/headers/providers and production upgrade/rollback remain separate and must not be claimed as tested. See update guide and Release Notes.


## D10 cumulative review
The D7 sections above are historical. D9 adds a bounded dictionary, read plans, owner-only stock.count, personal read adapters, short-lived dialogue conditions, local STT and default-off automation. Carbon 3.15.2 changes the Runtime dependency lock; update vendor and lock together. D10 adds fail-closed recognition/TTS policy when persisted settings cannot be read or validated, and a combined local STT/automatic read/context/TTS-consent browser scenario. The final package dry run is opt-in via the package-dry-run PR label and does not upload or publish packages. D10 full CI evidence and physical device checks remain pending.
