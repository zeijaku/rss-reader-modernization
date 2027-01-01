# V1.61 D5-B — Traffic query

The existing current-tab Traffic Widget read lifecycle supplies the optional schema-1 voice projection. A voice-enabled page adds include_voice=1 to the ordinary traffic.status read, not a separate API. Assistant joins a pending read, uses the current snapshot, or requests the ordinary nonforce read only if no snapshot exists and cooldown permits. Existing automatic cadence, server cache, owner authorization and configuration-generation invalidation remain authoritative. Pause/detach/settings changes settle voice waiters; Assistant cancellation does not abort the shared read.

The adapter validates ordered provider/agency/route identity, route count, schema and evaluation timestamp. Mode is determined by explicit provider registry IDs. Exact normalized route labels and explicit aliases (山陽本線 for JR West Hiroshima, 広島電鉄 for tram) are used; ambiguous or absent matches fail. Fresh/partial data is subject to the exclusive source/route deadlines and conservative elapsed wall/monotonic clocks. No abnormal reports requires complete fresh evidence; link-only, expired and unknown rows never imply normal operation. No delay minutes inferred from publication text. Results retain caveats, distinguish incomplete information, and recommend official information.

Speech is explicit and consent-gated. The optional internal router speechValidForMs and speechCheck limit playback to 60 seconds or the earlier source deadline, revalidate snapshot identity and current summary before playback, and never trigger I/O. Failure responses have no speech. Long summaries omit entire rows and direct users to the screen. No raw command sent to the API or provider, no automatic spoken alerts, no external notice text interpreted as commands. Actual live provider and hardware validation remains pending.

The ordinary Traffic browser regression also verifies pending-read sharing, snapshot reuse and waiter settlement on hide/detach. Runtime fixtures additionally cover settings-generation replacement and cooldown.

## 1.62.0 wake answers

[Skynet](voice-standby.md) uses the registered routes and the same Traffic snapshot. A verified bus-only Hiroden listing may support “no tram incidents reported” within the existing validity window. An unrecognized page cannot establish this. Rail refresh and retry limits remain 15 minutes. The assistant can speak a short failure reason for retrieval errors, parse errors, retry limits, expired or indeterminate data. This feedback does not authorize playback of expired route reports.
