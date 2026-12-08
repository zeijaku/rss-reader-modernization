# V1.61 D6-A — Widget operations

Only current-tab Weather, Traffic and Disaster are supported. Existing parser and router validation, explicit execution confirmation, owner/card identity, single flight and cancellation apply. No cross-tab search, mutation, deletion, settings change, or generic click selector is exposed.

Refresh calls the existing card's manual refresh path (force flag), shares a pending read instead of starting another, and respects the existing cooldown/cache/scheduler. Bridge returns started/joined/blocked/unavailable and a settled task for the first two. A completed read does not guarantee fresh or complete upstream data; response explicitly points to the Widget. Weather stale fallback is not successful. No automatic speech or repeat. Assistant cancellation does not abort shared reads.

Show returns a narrowly typed result only for widget.show. Router binds the original target and rechecks owner/tab/main/card identity after the Bootstrap modal is hidden. Focus and scroll happen after Bootstrap's focus restoration, without changing tabs or fetching information. Hidden/replaced targets or competing overlays prevent reveal. Focus outline uses theme CSS; no animation. No extra API or database change.

Actual Widget lifecycle runtime fixtures verify manual force flags, pending read sharing, completion, blocked cooldown and hidden-page refusal. The temporary focus class and tabindex are removed on blur.
