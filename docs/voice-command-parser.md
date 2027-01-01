# V1.61 D4-A / D9-C/D — local command parser contract

The parser is a pure, synchronous, closed-grammar classifier. It does not read a Widget, invoke an API, navigate, refresh, execute code, speak, or persist text. Call only on explicitly confirmed input. A parsed command is not an authorization or execution instruction. D4-B must independently validate and resolve against the current owner, current dashboard, actual available Widgets/routes/tabs and their freshness; never execute unknown or ambiguous commands.

## Result schema (1)

Successful: {schema:1,ok:true,raw,normalized,intent,target,params}. Failure: {schema:1,ok:false,code,raw,normalized}; no intent/params. Treat both raw and normalized as untrusted text, never HTML. No input history storage. NFKC, lowercase, horizontal whitespace, terminal punctuation and a single explicitly listed leading filler followed by a comma are normalized only for the closed grammar; original text remains available in the result.

| intent | target | params |
|---|---|---|
| weather.query | weather | period: today/tomorrow/now; metric: forecast/temperature/precipitation/rain/umbrella/cold/heat (now only forecast/temperature/cold/heat) |
| traffic.query | traffic | metric: status/delay/suspension; mode: all/rail/bus; routeQuery: null or explicit alias label, not an ID |
| disaster.query | disaster | empty |
| widget.refresh / widget.show | weather / traffic / disaster | empty |
| dashboard.switchTab | dashboard | tabIndex: 0–3 (spoken tab number 1–4) |

Weather relative dates are resolved by the downstream adapter against the configured forecast timezone; no arbitrary location/date inference. Traffic route aliases cover a small explicit initial Hiroshima-oriented dictionary (not a claim of provider availability). No fuzzy matching; unrecognized names need correction and a later dictionary extension. No route selection by substring; adapter must reject missing/ambiguous matches and unsupported mode/metric. Disaster only registered-region summary, never claims safety. No write commands, RSS search, AI fallback, arbitrary multi-action execution or negation interpretation. D9-D adds the bounded read-only coordination contract below.

Reject blank/invalid/over-limit inputs, recognized negation/cancellation markers, unsupported separators/multi-action patterns and all unmatched grammar. A failed parse has no executable intent. No automatic action even on success. The UI shows raw input and Japanese description, clears both upon edit/clear/close/new recognition.


## D9-C vocabulary and classifier boundary

- Canonical development dictionary: `tools/voice-dictionary.json`. Schema 1 groups periods, fillers, query target aliases, metrics, particles, shared query expressions, existing show/refresh actions, route aliases and labels.
- Edit the JSON and run `node tools/build_voice_dictionary.js`. Commit the JSON and generated block in `public/js/voice-parser.js` together. `node tools/build_voice_dictionary.js --check` and the existing parser regression check exact synchronization. No runtime fetch, Node.js production dependency, user-uploaded dictionary or external NLP service.
- Input normalization and rejection are separated from pure semantic classification. All vocabulary used to build regex alternatives is escaped literally. Ambiguous groups and overlapping query target/metric vocabulary are rejected at generation; full-string grammar, negation/control/separator guards and Router reparse/allowlist remain independent. Legacy grammar is retained for compatibility; some specialized weather/traffic expressions and safety rules remain code rather than dictionary data.
- Common query phrases such as 「について教えてもらえますか」 are shared by the three existing query targets. Date qualifiers are passed only where supported; traffic/disaster query current information, not future predictions. No fuzzy substring execution, writes, cross-tab reads, context or new adapters in D9-C.
- The generated parser remains one existing browser asset to preserve loading order and synchronous Router verification. D9-D introduces the validated read-only multi-intent plan below.

## D9-D coordinated read-only plan (schema 2)

- A single explicit shared query ending, two or three supported noun phrases joined by 「と」, optional 「まとめて」 before the query expression. Example: 「今日の天気と運行情報を教えて」「明日の天気と傘の必要性を教えて」「今日の気温と明日の気温を教えて」.
- Result: `{schema:2,ok:true,raw,normalized,intent:'multi.query',target:'multiple',params:{queries:[{intent,target,params},...]}}`. The existing schema 1 remains for single commands and failures. The original weather/traffic/disaster queries and D9-E read-only queries below may be in a coordinated plan.
- Explicit relative dates carry to the following noun phrases until overridden. Default is today. Traffic/disaster return current registered information, not predictions; if a future date applies to either, reject the whole input and ask for clarification via the existing unsupported-command path. Separate explicit today/current is accepted. No arbitrary dates/locations, duplicate identical queries, more than three queries, quoted instructions, negations, mixed navigation/refresh/write operations or unknown phrases. 「今日と明日の天気」 (elliptical noun) is not supported; use 「今日の天気と明日の天気」.
- Router reparses the original raw input, validates exact structure and all ordered typed child parameters; no executable child supplied independently by the UI. Each child resolves against the existing authenticated owner and current Dashboard tab, requiring a unique matching card and a registered handler. Missing/ambiguous card or unavailable adapter is an explicit failed item, never an automatic selection or cross-tab search.
- One parent request lease and 30-second deadline; children use existing owner-scoped adapter paths in parallel. Reads for the same card within that parent share a single promise/snapshot. Cancellation or timeout suppresses the aggregate and holds the lease until all children settle. If owner/tab/card resolution changes, discard the aggregate. An ordinary individual failure or stale snapshot becomes a labelled failed item; successful results remain visible. All failures produce no success or speech. Overall timeout or cancellation is not partial success.
- Display results in input order as plain text with per-item headings. Speech preserves whole item summaries within the existing 600-character limit, using a screen-detail notice if needed; no arbitrary truncation. For successful items use the shortest remaining TTL and all existing snapshot freshness checks. No auto-play, background microphone activation or new external service.
- Existing text confirmation, voice explicit submission, navigation/draft guards, shared audio lease and current-tab limitation remain. D9-E adds further read adapters; D9-F will add dialogue context.


## D9-E personal read adapters
- Calendar: existing authenticated `calendar.range.list` endpoint through the Calendar module, bounded browser-local today/tomorrow range, existing source visibility filter, event occurrences only (not cancelled occurrences/tasks). List up to 10 titles/times onscreen, total count and screen-detail notice in speech. External calendar availability can be partial; do not imply no events when external data is missing.
- Task: existing authenticated `widget.list` for the current tab and exact Task card, incomplete tasks only. No date = all, today = due on or before today, tomorrow = due tomorrow; undated included only in all. Show up to 10 titles/deadlines onscreen; speech count only.
- Mail: existing `mail.widget.fetch` for exact card's current folder, no message body/attachment or search request, count only; fresh fetched timestamp and folder consistency required. Mail fetch can contact the configured mail server.
- RSS: new-count badge on one ready/empty, nonbusy feed card; displayed count only, no re-fetch or clearing state. Multiple same-type cards remain ambiguous.
- Stock: new `stock.count` action reuses owner-bound `count_stock` without request filters. All nondeleted saved articles including archived; no owner, search, tag, or widget selector; session+CSRF+rate limit as existing API. Account-level read from a valid Dashboard context, does not open Stock.
- Memo: existing reveal control, no body retrieval or speech. No mutation or new external AI. Titles of personal events/tasks are not supplied to speech engine; all displayed answers use textContent. All personal answers are snapshots; replay bounded to 15 seconds with applicable context/date/folder/source checks, not a guarantee of no other-device changes. Widget ambiguity and cross-tab reads are not resolved in this stage.


## D9-F dialogue context
- Browser-memory only, one successful read's semantic date and (single target only) intent/metric; no transcript, response, personal titles or persistent history. Store only full successes from supported dated queries. Uniform-date compound queries retain only the shared date; differing dates and undated/current-only targets clear it. No inheritance into write, refresh, show or navigation.
- For a supported single read without an explicit date, inherit the prior relative date (weather/calendar/task); explicit dates override. A bare date question such as 「じゃあ今日は？」 can reuse only an unambiguous prior single target and weather metric. Prefixes じゃあ/では/それなら are accepted for the bounded read grammar only. Unsupported periods, ambiguous multi-target ellipses, negations and arbitrary actions are not inferred. Compound follow-up ellipsis and route/location inheritance are not implemented.
- Resolve to a canonical explicit read command using the same parser and Router reparse/allowlist; show expanded condition in the confirmation preview. Context guard checks a separate owner/tab/card identity binding (no retained raw command), same clock day and both wall/monotonic 120s TTL before submission. Unsupported inherited weather periods require an explicit new date rather than silently falling back. Router continues its independent execution-time checks. No re-use of data snapshots.
- Clear on failed/partial execution, explicit clear/reset, cancel, consent revocation, modal close, pagehide or hidden document; expired/changed context is discarded lazily and the UI is refreshed. Ordinary standalone queries still use existing defaults without a valid context. Relative days use the existing adapters' timezones; the context date boundary is the browser-local day.

## 1.62.0 wake questions

The [Skynet](voice-standby.md) path uses `parseSkynet` for a wake turn. Ordinary input keeps the standard parser. The optional `selectSkynetAlternative` only considers an unsupported first result with matching raw text. Reject conflicting topics, time frames, disallowed commands and conflicting interpretations. A replacement must be a single read-only query with a sufficiently similar predicate. Confidence alone cannot select a result. The router still validates the chosen question and its live target.
