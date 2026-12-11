# D9-A/B/C/D/E/F/G/H — Voice intent, compact interaction, shared dictionary and coordinated reads (development checkpoint)

Base: V1.61.0 review source 081a620b. Not a formal release, not deployable until a distinct verified preview package is prepared.

## Implemented scope
- Preserve the existing exact parser and Router typed validation; add anchored, composable aliases for dates, targets, query expressions and bounded cold/heat, rain, umbrella questions. Accept selected leading fillers. Never execute on keyword substring alone.
- Cold/heat advice uses validated current/daily forecast values, with explicit provisional thresholds (<10 C for cold, >=30 C for heat). It is not perceived temperature or personal advice. Existing freshness and unavailable-data checks remain.
- Single primary button: informed consent and recognition start; explicit stop/submission; if native speech ends first, hold transcript for explicit submission. No recognition starts automatically on opening. Text-only review remains supported. Existing Router target/owner/freshness checks and navigation/draft guards remain in force. No automatic speech.
- Move consent checkbox and test speech to detailed settings; preserve explicit consent storage/revocation and keyboard accessibility. Cancel remains available only when applicable.
- No DB migration, mandatory config or new external AI API for voice. A separate security correction upgraded the locked Carbon dependency to 3.15.2; deployment must update vendor and lock together. Browser native speech service disclosure remains.

## D9-C — shared dictionary and classifier
Canonical JSON vocabulary, deterministic generator, escaped literal matching and pure semantic classification are implemented. Existing single-command Router authorization remains unchanged. Shared query aliases and phrasing are extended. See [parser contract](voice-command-parser.md). The generated lexicon stays in the existing parser asset; no runtime network or Node dependency.

## D9-D — coordinated read-only plans
Schema 2 coordinates two or three existing weather/traffic/disaster queries in a single explicit submission. Conditions are inherited with explicit override. The Router independently reparses and validates each typed child; a single lease and deadline cover the aggregate. Same-card requests share a snapshot. Individual failures are labelled; valid results are combined in input order. Cancel/timeout/context changes invalidate the aggregate. Speech is bounded and guarded by child freshness. Tests cover the grammar, forged plans, shared reads, missing cards, partial results, lease/cancellation/timeout, stale results and browser fixtures. See [parser contract](voice-command-parser.md).

## D9-E — personal read adapters
Calendar, Task, Mail, RSS, Stock counts and Memo display are connected to the existing single/compound command interface. Stock adds an authenticated read-only count action with inventory and ownership tests. Calendar and Task titles are screen-only; speech uses counts. See the parser contract for exact scope and limitations. No writes or new external AI.

## D9-F — bounded dialogue context
Browser-only semantic date/target/metric, 120-second dual-clock expiry, prior target binding, explicit reset and lifecycle clearing. Only fully successful dated reads contribute context. Follow-up resolves to a canonical read using the existing Router; UI shows inferred conditions. No persisted conversation or external NLP. See parser contract for limitations.

## D9-G — recognition privacy modes
Independent owner-scoped recognition mode (standard/prefer/local/off), backward-compatible settings. Local feature/policy and Japanese pack availability checked by explicit action; installation is a separate action and may download browser data. Only a fresh explicit start invokes native recognition, with processLocally=true verified before native start in local mode. Prefer mode requires a separate labelled external-consent start for each fallback; errors never automatically retry externally. Local-only never invokes standard recognition from the Assistant. Off disables recognition only; TTS settings remain independent. GPT dictation keeps existing behavior. Actual browser implementation and Japanese language-pack support require device verification.

## D9-H — opt-in automation
Separate default-off auto-submit and auto-speak settings; silenceMs 500–3000 in 500 ms steps (default 1500). A manual start remains required. Uses native speechstart/speechend and final/interim results; no extra PCM capture. Speechend arms a grace timer; resumed speech cancels it; native end may occur sooner. No recognition result is auto-submitted before native end and only complete final results are eligible. A resumed speech event without newly finalized text cannot auto-submit the previous utterance. Explicit voice stop remains available. Router independently restricts automatic execution to reviewed read-only intents; refresh/show/tab navigation require manual action. Auto-speak applies to successfully executed voice reads (including partial read responses with valid summaries) only, requires existing consent, enabled synthesis, idle shared audio lease and valid speech snapshot; no fallback/retry or automatic mic restart. Text input remains manual. GPT dictation is unchanged. Native end timing and actual browser autoplay behavior require real-device checks.

## Subsequent scope, not delivered by D9-A/B/C/D/E/F/G/H
Cross-tab and ambiguous same-type Widget resolution, aggregate judgments beyond formatted summaries. Mutating compound operations are out of scope.

## Evidence and limits
Add parser/forecast fixtures and browser fixture assertions for combined consent/start, single explicit submission, natural recognition end without automatic execution, cancellation and settings. Existing text confirmation and integration tests are retained. CI and real microphone/device checks are required before preview packaging. No production deployment or formal publication. Version metadata is retained during source CI to preserve the existing final-package regression contract; this is not a release artifact. A later preview must have distinct version and asset revision.

D9-G browser API reference: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/processLocally and https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/available_static . Pack checks are bounded to 10s, install UI wait to 120s; a timed-out native operation remains reserved until settlement. The readiness display is cached for up to 60s; recheck and install do not open a microphone. No browser telemetry/network-wide guarantee is made. Existing microphone permission policy is unchanged; the browser enforces on-device recognition availability/policy. Settings must be saved to apply; failed storage persistence is reported and applies only to the current page.

## Post-D10 UI refinement
One visible execution action for a recognized voice result, automatic local parser/target preview for typed or edited input (no automatic execution, including IME composition), explicit execution remains required. Stale target/context requires explicit recheck, never silent rebind or execution. State and main-action icons, shorter disclosures with detailed help in a collapsed section, and no duplicate confirmed transcript. Explicit external consent, local-only policy, default-off voice automation, router checks and tab navigation guards are unchanged. Editing a voice result enters manual text mode. Unsupported grammar is unchanged.

## Post-D11 compact answer layout
After successful execution, retain the answer snapshot and concise command summary; hide repeated execution and unnecessary route details. Move the single microphone/control group below the answer, including the external-service disclosure, with a next-question label when recognition is already permitted. Failed/partial replies retain a manual retry when their original target is still valid; changed targets require explicit recheck, never silent rebinding. Input edits restore normal preview/execution. Clear is placed beside the input label, help is collapsed with brief visible privacy/retention/disaster notices. No data retrieval, parser, consent, permissions, automation or settings change.

## Post-D12 fixed voice action
Keep the single microphone action and disclosure at the top above the input throughout the voice lifecycle; supersedes the earlier move-below-answer layout. Use a readable green follow-up treatment only when the completed answer can be followed by an immediately available next question; preserve consent, language-pack checks, disabled/busy labels and typed-input action hierarchy. No DOM reparenting, extra button, retrieval or execution changes.
