# D9-A/B/C — Voice intent, compact interaction and shared dictionary (development checkpoint)

Base: V1.61.0 review source 081a620b. Not a formal release, not deployable until a distinct verified preview package is prepared.

## Implemented scope
- Preserve the existing exact parser and Router typed validation; add anchored, composable aliases for dates, targets, query expressions and bounded cold/heat, rain, umbrella questions. Accept selected leading fillers. Never execute on keyword substring alone.
- Cold/heat advice uses validated current/daily forecast values, with explicit provisional thresholds (<10 C for cold, >=30 C for heat). It is not perceived temperature or personal advice. Existing freshness and unavailable-data checks remain.
- Single primary button: informed consent and recognition start; explicit stop/submission; if native speech ends first, hold transcript for explicit submission. No recognition starts automatically on opening. Text-only review remains supported. Existing Router target/owner/freshness checks and navigation/draft guards remain in force. No automatic speech.
- Move consent checkbox and test speech to detailed settings; preserve explicit consent storage/revocation and keyboard accessibility. Cancel remains available only when applicable.
- No DB migration, mandatory config or new external AI API for voice. A separate security correction upgraded the locked Carbon dependency to 3.15.2; deployment must update vendor and lock together. Browser native speech service disclosure remains.

## D9-C — shared dictionary and classifier
Canonical JSON vocabulary, deterministic generator, escaped literal matching and pure semantic classification are implemented. Existing single-command Router authorization remains unchanged. Shared query aliases and phrasing are extended. See [parser contract](voice-command-parser.md). The generated lexicon stays in the existing parser asset; no runtime network or Node dependency.

## Subsequent scope, not delivered by D9-A/B/C
Full multi-intent registry/planning, conversation state, multi-read query planning and cross-tab/widget read adapters (including Calendar/Task/Mail), aggregate judgments, local-only STT, optional silence auto-submit and automatic playback. Design separately; do not relax safety by merely accepting multiple actions. A typed plan must validate each target and share conditions explicitly. Mutating operations are out of scope.

## Evidence and limits
Add parser/forecast fixtures and browser fixture assertions for combined consent/start, single explicit submission, natural recognition end without automatic execution, cancellation and settings. Existing text confirmation and integration tests are retained. CI and real microphone/device checks are required before preview packaging. No production deployment or formal publication. Version metadata is retained during source CI to preserve the existing final-package regression contract; this is not a release artifact. A later preview must have distinct version and asset revision.
