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
