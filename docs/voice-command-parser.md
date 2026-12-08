# V1.61 D4-A — local command parser contract

The parser is a pure, synchronous, closed-grammar classifier. It does not read a Widget, invoke an API, navigate, refresh, execute code, speak, or persist text. Call only on explicitly confirmed input. A parsed command is not an authorization or execution instruction. D4-B must independently validate and resolve against the current owner, current dashboard, actual available Widgets/routes/tabs and their freshness; never execute unknown or ambiguous commands.

## Result schema (1)

Successful: {schema:1,ok:true,raw,normalized,intent,target,params}. Failure: {schema:1,ok:false,code,raw,normalized}; no intent/params. Treat both raw and normalized as untrusted text, never HTML. No input history storage. NFKC, lowercase, horizontal whitespace and terminal punctuation normalization are only for the closed grammar; original text remains available in the result.

| intent | target | params |
|---|---|---|
| weather.query | weather | period: today/tomorrow/now; metric: forecast/temperature/precipitation/rain/umbrella (now only forecast/temperature) |
| traffic.query | traffic | metric: status/delay/suspension; mode: all/rail/bus; routeQuery: null or explicit alias label, not an ID |
| disaster.query | disaster | empty |
| widget.refresh / widget.show | weather / traffic / disaster | empty |
| dashboard.switchTab | dashboard | tabIndex: 0–3 (spoken tab number 1–4) |

Weather relative dates are resolved by the downstream adapter against the configured forecast timezone; no arbitrary location/date inference. Traffic route aliases cover a small explicit initial Hiroshima-oriented dictionary (not a claim of provider availability). No fuzzy matching; unrecognized names need correction and a later dictionary extension. No route selection by substring; adapter must reject missing/ambiguous matches and unsupported mode/metric. Disaster only registered-region summary, never claims safety. No write commands, RSS search, AI fallback, multi-command execution or negation interpretation.

Reject blank/invalid/over-limit inputs, recognized negation/cancellation markers, separators/multi-command patterns and all unmatched grammar. A failed parse has no executable intent. No automatic action even on success. The UI shows raw input and Japanese description, clears both upon edit/clear/close/new recognition.
