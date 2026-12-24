# V1.61 D6-B — Dashboard navigation

Only tabs 1–4 (internal indices 0–3) are accepted. Parser/Router require explicit execution and bind owner, original main element, source tab and target. Same tab returns a result without reload or navigation confirmation. A different tab requires a second native confirmation warning of unsaved transient state. Revalidate context and guards after confirmation, then use the existing dashboard-tab-swipe relative route via navigateFromVoice. No navigation during parse/recognition; no raw URL from input, no new API or DB changes. Pagehide uses existing Assistant/audio cleanup.

Voice navigation refuses active Memo edits/saves, nonempty Mail compose fields (including hidden forms), attachments and sends, GPT busy state or drafts/attachments in any thread (including inactive threads), known pending mutations, competing overlays, drag/sort and audio activity. GPT exposes only a boolean DOM marker, no draft content or new storage. The guards are intentionally conservative; even an unchanged Memo in edit mode or prefilled Mail reply can block. Finish/save/clear the relevant operation first. Unknown transient UI state is not comprehensively detected; the additional explicit confirmation warns of this. Ordinary link/swipe behavior is unchanged. No autosave, draft deletion or automatic navigation after rejection.

Runtime verifies strict destination validation, no-op, confirmation, context recheck, known draft/operation guards and existing route. Browser regression exercises real confirmation dismissal and navigation across themes. Production/device testing remains separate.

D7-A2: Memo checklist saves and busy Memo cards also block voice navigation; ordinary link/swipe behavior remains unchanged.
