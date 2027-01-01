## 1.62.0 - 2027-01-01

- Add opt-in Skynet wake-word detection on the Dashboard. Process standby audio locally, acknowledge a match, signal when to speak, read the answer and resume standby. Allow read-only queries while another tab is visible with separate consent.
- Support optional on-device profile storage and independent speed and background preferences. Keep microphone activation manual, prevent duplicate standby across tabs and stop active turns on logout. Standby itself never renews the session.
- Extend Japanese question parsing and spoken feedback. Optional recognition alternatives are limited to matching read-only questions. Keep confirmation for actions and preserve GPT dictation.
- Use Traffic's registered-route status for JR West and Hiroden tram answers. Distinguish confirmed bus-only notices from missing, expired or unreadable tram data. Preserve the 15-minute rail interval and retry limits.
- Keep the article menu usable on short cards and small screens. Refresh the standby worker and worklet cache keys together.
- Update the mail Runtime to egulias/email-validator 4.0.7 and nesbot/carbon 3.17.0. Application and asset revision are 1.62.0. No new migration beyond 040 or required configuration changes since 1.61.0.

## 1.61.0 - 2026-12-26

- Add confirmed, tentative and cancelled states to local events and individual occurrences. Migration 040 keeps existing events confirmed and existing overrides inheriting their series status. Preserve reminder history and support ICS status round trips.
- Exclude cancellations from spoken calendar counts, label tentative events on screen and keep titles out of speech.
- Coordinate concurrent automatic sign-ins and show session diagnostics to the account owner. Default the idle timeout to four hours, preserve explicit settings and keep the twelve-hour absolute default.
- Keep automatic reads and speech off by default. Allow a 1, 2, 3, 5 or 10 second review and cancel on edit.
- Add shared Japanese browser-native speech recognition and synthesis, a page-local audio lease, explicit consent/start, owner-keyed browser preferences, text input and keyboard shortcut (Alt+Shift+V). No automatic microphone start or saved transcript/audio history; optional auto-submit/read playback are default-off.
- Add closed-grammar parser and typed router with explicit input confirmation and execution, strict owner/tab/card identity, cancellation, bounded responses and freshness checks. Weather, Traffic and Disaster query/refresh/show reuse existing Widget reads, scheduling and cooldowns; stale, incomplete and unknown evidence does not imply normal service or safety.
- Add guarded Dashboard tab navigation via existing routes; block known unsaved Memo/Mail/GPT drafts and busy operations, revalidate after confirmation, and warn that other transient state may be lost.
- Reuse shared recognition for GPT microphone while retaining existing authorization, explicit dictation, attachments and sending. Dashboard same-origin microphone permission only; unrelated endpoints deny microphone access. Independent local-only synthesis and Assistant recognition settings; GPT dictation remains unchanged.
- Add deterministic runtime and eight-theme Chromium coverage, UI readability and current Settings regression, six additional MariaDB contracts, warning-free drawer fixture, package payload/private-state and non-publishable preview verification. D7-B baseline CI #1820 passed; historical Python Playwright scenarios and real devices/providers remain limited as documented.
- Set application and asset revision to 1.61.0. Add authenticated owner-only stock.count and retain the 1.60.1 dependency lock. PHP 8.3 minimum for distributed Runtime.

- Extend the shared dictionary and bounded grammar to Calendar, Task, Mail, RSS, Stock and Memo display; support up to three read-only coordinated queries and short-lived semantic date context. Keep personal event/task titles screen-only. Add opt-in local recognition and auto-submit/playback with explicit external consent and lifecycle guards.

## 1.60.1 - 2026-12-24

- Recover queued Mail startup reads after failures and time only active requests.
- Recheck RSS cache and retry state after lock contention. Reuse parsing for byte-identical stale bodies.
- Add page-local queue timings and optional, default-off cached RSS headline previews.
- Include mail runtime updates to ImapEngine 1.25.12, Carbon 3.15.2 and Symfony Mime 7.4.27. No new migration or mandatory configuration.

## 1.60.0 - 2026-12-07

- Add owner-scoped Disaster Widget with up to ten scoped official region codes and eight selectable disaster categories, using existing dashboard storage. Select from a collapsible 47-prefecture tree with official municipality/ward choices and direct name search; retain advanced scopes and existing stored codes.
- Parse validated JMA earthquake/tsunami, weather and landslide warnings, designated river flood forecasts, typhoon, volcano and supplementary advisories; distinguish official revisions, cancellation, release, expiry and unknown evidence. Do not infer safety or complete coverage.
- Share bounded private JMA XML cache with Earthquake Widget, fixed HTTPS URLs, no redirects, atomic writes, retry/backoff, shared budget and on-demand refresh. Validate regional catalog and official crosswalks.
- Add priority ordering, regional context, category filtering, acquired-evidence history and responsive presentation; retain important unmatched warnings. History is bounded, not an authoritative active-alert registry.
- Add structured Japanese voice projection only, with typed official metadata, validity/recheck separation, stable evidence IDs and automatic delivery disabled.
- Add official links for river levels and evacuation information; direct acquisition, emergency earthquake warnings and automatic speech are out of scope.
- Add focused, real HTTP and eight-theme browser regression, private-cache packaging checks and live JMA acquisition checks. Actual hosting verification and live examples of every report remain separate.
- Set application and asset revision to 1.60.0. No new migration, mandatory configuration or dependency changes; distributed Runtime requires PHP 8.3+.

## 1.59.0 - 2026-12-07

- Add opt-in JR West Hiroshima-area and Hiroden tram official publication adapters with fixed HTTPS endpoints, bounded parsing and route mapping, independent server-side flags defaulting to false; Astram Line remains link-only.
- Share private provider-level publication cache (900-second status and daily JR master), bounded retry/backoff, nonblocking locks, atomic writes and existing outbound security checks; manual refresh does not bypass the shared cache.
- Display classified official cancellation, delay, suspension, recovery and validated route-report absence directly in the Traffic Widget, distinguish old bulletins (24 hours), missing/expired/failed evidence and actual observed-current state. Do not infer normal service from absence.
- Add offline deployment preflight and permission-gated single-source diagnostic; retain existing bus GTFS, Weather, owner-scoped settings and independent voice current-state contract.
- Extend classification, activation, HTTP, concurrency and desktop/mobile regression checks across eight themes. Live acquisition and user dev.3 display verified; source authorization and live examples of every incident type are not established.
- Set application and asset revision to 1.59.0. No new migration, mandatory configuration or dependency changes; PHP 8.3 minimum for distributed Runtime.

## 1.58.1 - 2026-12-05

- Update existing Traffic Widget settings in place without full Dashboard reload; preserve status snapshots for display-only edits and invalidate obsolete reads when routes change.
- Skip upstream catalog refresh for unchanged stored route selections while retaining owner and registry validation; changed routes still require catalog validation.
- Identify link-only providers in the selection menu and card; distinguish unsupported automatic retrieval from unknown live status.
- Extend API and Chromium regression coverage, including all eight themes and sibling isolation. Create/delete continue to reload the Dashboard. No new railway data source, migration, mandatory configuration or dependency changes.
- Set application and asset revision to 1.58.1.

## 1.58.0 - 2026-12-05

- Add owner-scoped Traffic Widget with up to ten ordered provider/agency/route selections, title and display options, using existing dashboard storage.
- Register three Hiroshima bus GTFS/GTFS Realtime feeds and link-only JR West, Hiroden tram and Astram Line catalogs; no arbitrary fetch URLs.
- Parse bounded GTFS ZIP/CSV and realtime data; distinguish reported delays, cancellation/notice scope, missing, partial, stale and expired evidence without assuming normal operation.
- Share private provider/feed cache with bounded freshness, atomic writes, nonblocking locks, retry gates and fixed outbound security checks.
- Add dashboard refresh lifecycle, compact and responsive layouts, official links and optional Japanese structured voice summary without audio synthesis.
- Extend offline real-sample excerpt, synthetic scale, multi-owner HTTP security, process concurrency, browser and package regression checks. Original full-sample replay was not performed; publication proceeds with this documented limitation.
- Set application/asset revision to 1.58.0 for formal release. No new migration, mandatory configuration or dependency changes; PHP 8.3 minimum for distributed Runtime.

## 1.57.0 - 2026-12-04

- Expand Weather current conditions with apparent temperature, humidity, wind direction/speed/gusts, pressure, precipitation and day/night icons; retain the existing current and daily summary.
- Add up to 12 displayed hourly forecasts with a temperature graph and precipitation information; derive dated rain outlooks and umbrella advice for today/tomorrow without treating missing values as zero or forecasts as observations.
- Add optional daily precipitation totals, maximum UV and wind/gust forecasts, and seven per-widget display switches. Preserve legacy defaults, owner-scoped settings and presentation-only updates without extra forecast requests.
- Coalesce saved location/day changes during pending reads; prevent stale responses from replacing the latest settings. Improve desktop grid sizing, mobile page scrolling, hourly horizontal scrolling and modal touch targets.
- Link to official JMA radar and Ministry of the Environment air information even on fetch failure; preserve the separate Air Quality Widget, fixed HTTPS destinations and existing outbound security boundaries.
- Keep the existing cache envelope/key and TTL; refresh on the next read after local date rollover, retain dated stale forecasts on failure, handle skipped DST midnight and reject invalid required fields or malformed cache payloads.
- Add versioned Japanese voice summary data to the existing owner-scoped forecast response, independent of display switches, with explicit unknown and stale handling. No speech engine, microphone change or new API endpoint.
- Extend Current tests for forecast parsing/cache, API ownership/validation with offline fixtures, settings and request races, 32 layout combinations, and safe official links. PHP 8.3 minimum for distributed Runtime; PHP 8.1 source regression is compatibility-only.
- Set application/asset revision to 1.57.0. No additional migration, mandatory config or dependency changes from V1.56.0; preserve private data and existing security/operational requirements. Live provider and production device verification remain operator checks.

## 1.56.0 - 2026-12-02

- Add bounded metadata-only communication telemetry, page-local read scheduling (three concurrent dispatches), safe retry classification and shared startup discovery; keep mutation semantics and avoid automatic paid/write retry.
- Harden authenticated ownership/capability boundaries across existing API and direct routes; preserve default Mail/Remote eligibility, optional MFA and existing accounts.
- Support resumable mixed-key credential rotation and optional encrypted ICS URLs; migration 039 widens the existing ICS URL column. Add coordinated encrypted backup/restore procedures and synthetic rollback checks.
- Strengthen password writes, step-up/recovery/session controls, parser/upload/download/notification link boundaries, rate limits, optional file quotas, private runtime packaging and dependency audits. Preserve existing data and UI.
- Add optional installation/owner monthly GPT limits, uncertain-charge holds, replay protection, untrusted article/attachment isolation and safe generated links. Local cost estimates are not provider billing guarantees.
- Harden Mail/Remote and shared outbound HTTP transport (pinned public IP, TLS, proxy bypass prevention, bounded reads and failover); owner-scope Reader Full Text cache and admit image cache misses against the existing network budget.
- Verify paired V1.55.1 comparison on PHP 8.3/8.4, 197-action trace and 30-table schema/migration/restore, File Library/GPT recovery and full CI. Lower request concurrency trades some healthy cold-cache completion latency for lower queue pressure; no production speed guarantee.
- Set application/asset revision to 1.56.0. PHP 8.3 minimum. No additional SQL or required config versus dev.16 with migration 039 applied; preserve private data and replace vendor as a unit when updating from older versions.
- Retain optional MFA, documented Remote Files live compatibility investigation, hosting 503 monitoring and incomplete ASVS/operational evidence as follow-up. No ASVS certification or production deployment claim.

## 1.55.1 - 2026-11-28

- Fix official Runtime Composer platform resolution for PHP 8.3; validate actual extracted package autoload and HTTP on PHP 8.3/8.4 before release. Minimum supported PHP is 8.3. No feature or database changes.

## 1.55.0 - 2026-11-28

- Extend Memo to 16,000 Unicode code points and Text/Markdown formats with additive migration 038; preserve existing Text data and source whitespace.
- Add bounded safe Markdown rendering, checklist persistence, toolbar, fullscreen editing, edit/preview switching and 100-operation undo/redo with IME event handling.
- Add owner-scoped duplication, saved-source TXT/MD downloads and last-updated display.
- Protect concurrent changes using full revisions; preserve drafts on failed saves and invalid refresh responses.
- Verify real HTTP and Chromium/SQLite lifecycle, MariaDB migration and PHP 8.1/8.4 regression. Keep other features unchanged.
- Set application and asset revision to 1.55.0; retain official package and release gates.

## 1.54.0 - 2026-11-28

- Add local Calendar ICS import/export in a third Calendar management tab; keep external subscription behavior unchanged.
- Persist event UIDs with additive migration 037, support full series/exception export and bounded period export, reminders, standard fields and optional RSS Reader metadata/date marks.
- Add read-only import preview, default add-only or explicit update, owner/Calendar/UID duplicate detection, stale-preview rejection and transactional rollback. Unsupported rules are reported; absent existing events are not deleted.
- Add individual ICS and all-Calendar ZIP downloads, responsive desktop/mobile controls, HTTP round-trip and browser checks.
- Update application and asset revision to 1.54.0. Preserve existing Memo and other widgets. Require migration 037 for upgraded databases.
- Retain official Runtime and Complete Source package gates and add migration verification.

## 1.53.0 - 2026-11-27

- Release the accumulated GPT Widget work through dev.26, including article questions, file input, browser speech input, model selection, formatted responses and estimated API balance.
- Add Calendar date marks and schedule/date-mark search, owner-scoped migration 036, and a shared Dashboard/Stock Calendar header.
- Include the existing SLG Stage 1/2 CPU gameplay and presentation improvements, Cursor Field touch controls and compact YouTube controls from the development branch.
- Update version and asset revision to 1.53.0. Existing dev.20+ installations with migration 036 applied require no additional SQL.
- Preserve the PHP 8.1/8.4 regression and official Runtime/Complete Source release gates.

## 1.51.0 - 2026-11-10

- Integrate the user-verified ICS subscription work from development checkpoints v1.51.0-dev.1 through dev.4 as a dedicated Calendar feature release, based only on stable v1.49.1. Do **not** include the in-progress v1.50 Precision Sniper or unrelated game code.
- Add owner-scoped subscription management with HTTPS-only private ICS URLs, per-calendar name/color, authenticated/CSRF-protected actions, and bounded SSRF-safe retrieval. Do not expose private subscription URL tokens or raw ICS via API.
- Parse cached iCalendar VEVENTs into read-only Calendar display events (month/week/day) without writing to local Calendar event tables. Cover dates, all-day semantics, common TZID/time zones, and typical RRULE/EXDATE/RDATE/RECURRENCE-ID recurrence and exceptions. Keep complex unsupported RFC 5545 variants explicitly out of scope.
- Add a dedicated Calendar management tab for ICS sources, distinguish status, and allow source visibility filters. Keep local Calendar create/edit/delete, occurrence changes, task integration, drag/drop and existing event UI separate from external read-only entries.
- Refresh due subscriptions using a 30-minute owner/feed TTL while Calendar is visible; browser checks approximately every three minutes or after reopening/returning. Manual Calendar refresh also checks subscriptions but respects a minimum 60-second interval. Each API request fetches at most one remote source, and the normal Calendar range endpoint never makes external requests.
- On successful ICS changes (including deletions yielding a valid empty calendar), replace the cached body and refresh the visible Calendar. On HTTP/validation failure, retain the last successfully cached body, expose a safe status indicator and back off until the next due check. Actual third-party ICS publication may lag.
- Add additive database migration `035_v1_51_calendar_ics_subscription.sql` and update the fresh-install schema/verifier; existing users who installed Dev1 migration 035 must not reapply it. No mandatory new private settings or public PHP endpoints.
- Extend ICS parser, isolation, auto-refresh, database contract and UI tests; verify PHP 8.1/8.4, Apache isolation, release-ready checks, secret scan, Runtime and Complete Source packages, manifests and checksums. User confirmed the latest Dev4 update; full browser and all external provider variants remain unverified.

## 1.49.1 - 2026-11-10

- Refine Calendar create/edit modals with Bootstrap theme-aligned layout, grouped source Calendar and event color, highlighted date/time panel, and existing collapsible details. Preserve recurrence, reminders, deadline highlighting, and occurrence-level edit controls.
- Add 30-minute, 1-hour and 2-hour time-duration shortcuts, preserving date rollover and existing end-time shift. Keep all-day and manually adjusted times.
- Show matte square color swatches for all five event colors in a Bootstrap dropdown, preserving the original select and blue/red/green/yellow/purple backend values; fall back to native select when the Bootstrap dropdown is unavailable.
- Backport ONLY Calendar UI improvements user-tested in v1.50.0-dev.16, excluding in-development Precision Sniper. No schema migration, server API changes or mandatory new configuration.
- User confirmed Dev16 visually/functionally without observed issue; CI and Release Workflow handle broader regression, package and security checks. This does not establish complete cross-browser coverage.

## 1.49.0 - 2026-10-22

- Deliver the staged Dashboard integration and Article Actions modernization verified in Dev4–Dev10-D, preserving existing Feed, Search Feed, Reader Mode, Stock, Task, Clipboard and X interactions.
- Extract Feed rendering, feed retrieval, title/tooltip behavior, widget-order and tab-swipe ownership into separate browser modules while keeping Dashboard event wiring and shared request/CSRF handling consistent.
- Split Article Actions into menu geometry, active selection/keyboard navigation, URL copy/X sharing, Stock mutations, Task creation, and Reader Mode controllers with explicit inter-module dependencies and no duplicate article selection state.
- Fix Reader Mode regressions caused by earlier JavaScript scope separation: reuse Feed safe URL validation and error classification, preserve RSS text safety, full-text extraction and RSS fallback on failure.
- Extend current Node runtime, PHP contract and browser-harness tests; verify PHP 8.1/8.4 regressions and Apache isolation. Historical browser automation that lacks Playwright remains a verification limitation; staged PC smoke tests were completed by the user.
- Maintain the existing 2MiB default outbound HTTP response safety limit, including the clear feed-card `response_too_large` error and retry behavior; no special bypass for oversized RSS sources.
- Preserve database schema, backend API actions and mandatory runtime settings. The complete runtime must also include pinned Composer IMAP dependencies; release package gates verify Mail autoload and archive contents.

## 1.48.0 - 2026-10-13

- Expand Remote Files with Sort, search, file type filters, multiselection and batch delete/move.
- Add per-file Upload progress, queue stop, directory Upload preserving structure and ZIP download for mixed File/Directory selection.
- Preserve leading dots in Remote Files Upload names without changing File Library normalization. Maintain existing non-recursive directory deletion.
- Add the new ZIP endpoint to the Apache public allowlist and Public Endpoint Matrix. ZIP operations require PHP ZipArchive.
- Improve responsive Remote Files filter and action layout. No database migration or new mandatory configuration.
- User validated dev1–dev9 basic FTPS functionality; CI and release dry-run performed as release gates. See docs/v1.48.0-release.md for deployment and verification limits.

## 1.47.0 - 2026-10-13

- Introduce a per-authenticated-user, file-backed API request rate limit after method/authentication/CSRF/request-size checks. Preserve standard API error handling, and return HTTP 429 with Retry-After on limit exceed. Defaults are 600 total and 120 selected network-heavy requests per 60 seconds; these are compatibility-first provisional operating limits, not empirically optimized thresholds.
- Add private deployment setting `APP_REMOTE_PLAINTEXT_FTP_ENABLED` to allow or deny plaintext FTP. Default `true` preserves old behavior; `false` rejects new and saved FTP connections without deleting connection records. SFTP and FTPS are unaffected.
- Minimize unhandled exception logging at API and bootstrap boundaries by omitting raw error messages/source paths and using bounded correlation references; this does not claim a full audit of all module logs.
- Add `AcceptPathInfo Off` and denial rules for unknown PHP PATH_INFO, compound executable names and alternative PHP extensions. Preserve the existing exact 23-endpoint PHP allowlist and canonical navigation routes.
- Add isolated Apache 2.4 tests for both supported DocumentRoot layouts, unchanged security headers, forbidden paths, and a PHP backend integration check for the coexistence of common CSP and per-response sandbox CSP.
- Keep the enforcing CSP unchanged; the speculative Report-Only policy remains confined to tests. Do not force stricter script/style/connect/media/frame directives or HSTS without verified browser/hosting compatibility.
- Synchronize the Current public endpoint matrix and security documentation with the 23 actual endpoints and add documentation parity regression checks. Keep all application database structures and mandatory configuration unchanged.
- Verify current PHP 8.1 and PHP 8.4 regressions, plus isolated Apache/PHP tests. Production smoke-test feedback reported no apparent issues in P0/P1/P2-C checkpoints; complete browser/load/hosting configuration verification remains a limitation.

## 1.46.0 - 2026-10-08

- Complete a staged frontend modernization without changing the application's backend security boundaries, database schema, public API contracts, or required configuration. V1.46-A records the dependency/load-order/CSS legacy audit used to choose low-coupling migration targets.
- Split the low-coupling Dashboard Task, Memo, Game and Clock controllers out of the monolithic `dashboard.js` while preserving existing load order, API actions, payloads, Drag & Drop/feed/Calendar/Mail ownership, and Widget behavior.
- Reduce direct jQuery DOM/event coupling in those four split controllers. Add native Promise/button adapters around the existing shared Dashboard transport so CSRF rotation, unauthenticated reload handling and API error semantics remain centralized. The shared `$.ajax()` transport intentionally remains for a future dedicated migration.
- Refine Task Item mutations so create/update/toggle/delete refresh only the affected Task Widget through owner-scoped `widget.list` instead of reloading the whole page. Task Widget create/update/delete continue to use full reload because layout/style settings can change.
- Fix narrow one-column Clock clipping by preferring container-relative sizing when supported and retaining a conservative fallback for older engines.
- Keep Bootstrap / Bootswatch 5.3.8, jQuery 3.7.1, Font Awesome Free 6.7.2 and PHPMailer 7.1.1 after dependency audit. Defer jQuery 4 and Font Awesome 7 to dedicated future migrations rather than expanding the finishing phase.
- Update hls.js from 1.6.16 to 1.7.3 and vendor the official minified artifact locally. Preserve lazy loading, exact runtime-version validation, Native HLS fallback, bounded Network/Media recovery and no-autoplay behavior while removing the runtime executable-JavaScript dependency on jsDelivr.
- Consolidate the former Calendar R3 polish CSS into `calendar-polish.css` and the Drawer visual/mobile/catalog layers into `drawer-catalog.css` while preserving their previous cascade order. Remove the now-unused patch CSS files from the Current source tree during final cleanup.
- Remove obsolete hls.js 1.6.16 and Font Awesome 5.3.1 license copies after confirming Current runtime/notices use hls.js 1.7.3 and Font Awesome 6.7.2.
- Add focused dependency artifact/hash, HLS loader retry/version/fallback, CSS-consolidation and Current compatibility tests, then verify the complete Current regression on PHP 8.1 and PHP 8.4. No database migration or required configuration change is introduced.

## 1.45.0 - 2026-10-06

- Add Feed Category management on RSS Management using the existing owner-scoped `feed_metadata.category_path`: assign or clear a Feed Category, create a path while editing a Feed, filter the registered RSS list, rename a Category across active owned Feeds, and delete a Category by returning its Feeds to Uncategorized. No Category table or database migration is introduced.
- Add Feed Category filtering to All RSS Recent. Existing Widgets without a stored Category remain equivalent to `すべて`; `未分類`, exact Category paths, hierarchical paths, and a real Category named `all` remain distinct. Matching owned Feed sources are selected before outbound RSS fetching.
- Add a separate `自分のRSS Category` filter to Search Feed while preserving the existing common-RSS `category` filter. For `owned` / `both` scopes only the owned source set uses `owned_category_path`; common RSS keeps its independent Category behavior. The final browser implementation avoids depending on a modified cached `dashboard.js` by using the dedicated `search-feed-owned-category.js` helper.
- Harden OPML Category interoperability. Nested OPML outline hierarchy remains authoritative; flat OPML `category` attributes are parsed as comma-separated slash-delimited paths and the first path is used for the application's 1 Feed = 1 Category model. Export retains hierarchy and also emits a standard slash-delimited `category` attribute.
- Preserve duplicate-import behavior: an existing owned Feed keeps its current title/site/category metadata, same-file duplicate URLs use the first successful import, and another owner's same URL does not block the current user's import.
- Preserve existing security and compatibility boundaries: owner/active Feed scoping, POST + CSRF mutation paths, OPML UTF-8/control/DOCTYPE/ENTITY protections, network fetch boundaries, legacy Search/All RSS Recent settings, and all non-RSS features. No DB migration or required config change.
- Verified focused Category/API/UI/SQLite/OPML round-trip/security-limit coverage, full Current regression on PHP 8.1 and PHP 8.4, and user browser confirmation of RSS Management, All RSS Recent and Search Feed Category behavior.

## 1.44.0 - 2026-10-05

- Add owner-scoped multiple Calendar sources with create/rename/color/delete management, a default Calendar, and a multi-select visibility filter. Existing events are backfilled to each owner's default Calendar, while Calendar membership is preserved across normal edits, recurrence, occurrence handling, Copy and Drag & Drop.
- Add optional event Location data for parent events and occurrence overrides. Calendar details can open an encoded Google Maps search URL without Google Maps/Places API keys or OAuth.
- Preserve existing Calendar day/week/month views, Reminder, Deadline highlight, event colors, URL/Memo, Task projections and partial-refresh behavior while integrating Calendar source metadata.
- Refine Calendar UI after browser review: keep the source filter on the primary desktop toolbar, group right-side Calendar controls so later CSS cannot auto-place the filter on a second row, use colored layer-group source icons, and organize the add/change event modal schedule controls into one aligned desktop grid with a one-column Smartphone fallback.
- Add MySQL/MariaDB migrations 033 and 034. Shared-host compatibility avoids `information_schema` reads and uses hidden owner=0 / flag=255 Calendar-source marker rows for idempotent DDL completion. Existing V1.43.1 databases must apply 033 then 034; fresh installs use the current schema directly.
- Verified PHP 8.1 / PHP 8.4 Current regression and user browser confirmation of the Calendar toolbar, source icons and reorganized event modal.

## 1.43.1 - 2026-10-04

- Normalize Dashboard Widget chrome across the supported card families: 1px outer border, 4px radius, clipped overflow, and a non-shrinking 44px visible header.
- Move Feed and Search Feed colored headers out of `table > thead > tr > th` into normal div headers directly under `.feed-card-inner`, removing the table-layout exception that could render Feed headers shorter than other Widgets.
- Preserve existing Feed/Search selectors and behavior, including refresh/edit actions, All RSS Recent specialization, article rows, Stock and Summary handling.
- Refine the desktop Page Top control so its Japanese label is explicitly split into `ページ` / `上部`, while retaining the existing button size/font and the mobile 48×48 arrow-only presentation.
- No DB migration, config, API, auth, RSS retrieval, Reader, Mail transport, Remote Files, Game or Calendar behavior changes.

## 1.43.1-dev.3 - 2026-10-03

- Remove the remaining table-layout exception from Feed and Search Feed headers. Move their colored title/action bar out of `table > thead > tr > th` and render it as a normal div directly under `.feed-card-inner`, matching the structural model used by the other Dashboard Widgets.
- Remove the old Feed `thead/tr/th` height workaround and keep the common 44px div-header contract as the single source of truth.
- Preserve existing Feed table bodies, refresh/edit selectors, All RSS Recent specialization, article rendering and search behavior.
- Extend contract/browser coverage to require that Feed headers are div elements outside the table and still render at 44px.

## 1.43.1-dev.2 - 2026-10-03

- Re-audit all Dashboard Widget card/header implementations, including CSS injected after page load by Information/Calculator/Blind Spot modules and separately loaded Mail/X/Game styles.
- Define one authoritative Dashboard card chrome contract across Feed, Search Feed, Clock, Memo, Task, Calendar, Links, Weather, Game, Mail, Information/Connection Monitor, Blind Spot, Calculator, Camera Video and X: 1px border, 4px outer radius, clipped overflow, and a non-shrinking 44px visible header.
- Keep the dev.1 Feed table row/cell 44px fix and desktop Page Top spacing change. Widget bodies and feature behavior are unchanged.
- Extend focused contracts/browser fixtures to assert the actual outer-frame radius/clipping/border and 44px header geometry across all rendered Widget families.

## 1.43.1-dev.1 - 2026-10-03

- Align Feed / Search Feed header table rows and cells to the existing 44px Dashboard Widget header contract so colored headers match div-based Widgets such as Game and utility cards.
- Refine the desktop Page Top control from 64px to 72px width with 6px horizontal padding so the `ページ上部` label has visual breathing room. Keep the narrow/mobile 48×48 arrow-only control unchanged.
- No Game, Calendar, RSS retrieval, Remote Files, DB, API, auth or content behavior changes.

## 1.43.0 - 2026-10-03

- Release the redesigned Cursor Field as a free-body Canvas physics toy. Three initial circle/square bodies drift independently, reflect from the Widget's inner walls, and collide with each other without rotation.
- Treat mouse/pen input as a moving circular collider so users can redirect bodies directly; pointer motion transfers bounded momentum. Clicking empty space adds a stationary circle/square body, occupied clicks add nothing, and total bodies remain capped at 24.
- Preserve existing Cursor Field lifecycle behavior: body state survives Widget resize by proportional remapping, off-screen/hidden animation pauses, reduced-motion starts without autonomous movement, and there is still no score, persistence, network, DB or API behavior.
- Ship the user-confirmed dev.2 tuning: autonomous and pointer-driven motion are reduced by about 30%, with a muted blue-gray / sage / dusty-violet / taupe palette.
- No other Game, Calendar, DB, API, auth or shared Widget runtime behavior is changed.

## 1.43.0-dev.2 - 2026-10-03

- Keep the dev.1 Cursor Field mechanics unchanged while reducing autonomous motion and pointer-driven acceleration by about 30%, including initial speed range, maximum body speed, pointer speed cap and pointer momentum transfer.
- Replace the brighter blue/cyan/purple/green body palette with muted blue-gray, sage, dusty violet and taupe tones for a calmer visual treatment. Shape size, collision rules, wall behavior, click spawning, resize preservation and body limit are unchanged.
- Cursor Field remains the only runtime feature changed from V1.42.0; no other Game, Calendar, DB, API, auth or shared Widget behavior is modified.

## 1.43.0-dev.1 - 2026-10-03

- Rebuild only Cursor Field as a free-body Canvas physics toy. Replace the 14×9 anchored square grid with three initial circle/square bodies that drift independently and reflect from the Widget's inner walls.
- Add elastic body-to-body collisions without rotation, treat the mouse pointer as a moving circular collider that can redirect/accelerate bodies, and add stationary circle/square bodies by clicking empty space. Occupied clicks do nothing and total bodies are bounded at 24.
- Preserve body state across Cursor Field resize by scaling positions instead of rebuilding the field. Continue to pause animation off-screen/hidden, respect reduced-motion by suppressing autonomous initial velocity, and retain no score, persistence, network, DB or API behavior.
- Add focused physics and browser regressions for wall/body/pointer collisions, click spawning, resize preservation, narrow/desktop layout and page overflow. No other Game, Calendar or shared Widget behavior is changed.

## 1.42.0 - 2026-10-03

- Release the production-confirmed Calendar deadline repeat pulse: urgent opt-in deadlines keep their static three-edge emphasis and repeat the existing pulse once per active minute without adding one-minute API polling; hidden-tab time pauses the cadence and reduced-motion keeps the static cue only.
- Release the Tower Defense strategy expansion: stages 1–3 retain 12×8 single routes, while stages 4–6 use fixed 24×8 dual-entry/dual-route maps with short final merges and blocked terrain. Easy / Normal / Hard / Nightmare keep identical maps while changing economy, base HP, enemy composition/count/HP/speed/reward and spawn timing.
- Promote browser save schema 2 with Stage×Difficulty checkpoints and 6×4 star records. Valid V1.41 schema-1 progress migrates to Normal while the original `.state` key remains untouched for rollback; only old towers colliding with new roads are relocated deterministically.
- Finalize wide-board presentation: narrow/two-column cards and phones scroll only the 1080×360 board, while sufficiently wide three-column cards and expanded desktop view show the full board. No DB migration, server API, auth, cross-device sync or external asset changes.

## 1.42.0-dev.2 - 2026-10-03

- Keep the 1080×360 Tower Defense wide board fixed at about 45px per tile, but constrain the wide TD shell to the actual Game card width so two-column desktop cards use the board's own horizontal scroller instead of clipping the center of an oversized child.
- Preserve full-board display when the card is wide enough, including the user's three-column layout, and retain smartphone board-only scrolling. No map, route, tower, difficulty, save schema, DB or Calendar behavior changes.
- Add browser regression coverage requiring a two-column desktop card to have real horizontal overflow and a movable scrollLeft, closing the gap in dev.1 where the test only allowed clientWidth === scrollWidth.

## 1.42.0-dev.1 - 2026-10-02

- Keep Tower Defense stages 1–3 on the existing 12×8 single-route layouts and expand stages 4–6 to fixed 24×8 wide layouts with two separated entrances/routes, short final merges and central blocked terrain. Wide boards retain ~45px cells and use board-only horizontal scrolling on narrow cards/phones.
- Add Easy / Normal / Hard / Nightmare selection before play. Maps never change by difficulty; starting gold/base HP, enemy counts/composition/HP/speed/reward and spawn gaps do. Every wide-stage Wave uses both routes; Waves 4/8 send Bosses from both entrances.
- Upgrade browser save schema from 1 to 2 with difficulty in checkpoints and 6×4 stage/difficulty star records. Existing V1.41.0 stars migrate to Normal. Keep the original `.state` key untouched and save new progress under `.state.v2`; also retain the schema-1 payload inside `legacyV1`. Wide-map road collisions relocate only the conflicting old towers to the nearest buildable cell.
- Preserve preparation-first play, tower placement/upgrade/sale, hit feedback, browser-local storage, no cross-device sync, no DB/API/auth changes. This TD branch is based on the pending 1.41.1-dev.1 Calendar correction to avoid Version/Asset Revision conflicts.

## 1.41.1-dev.1 - 2026-10-02

- Repeat opt-in Calendar urgent deadline pulses every one active minute after the initial 1.8-second × 3 pulse, while retaining the static red top/right/bottom emphasis between pulses.
- Keep one client-side pulse scheduler across DOM/card replacement, pause its cadence while the tab is hidden, and disable pulse scheduling under prefers-reduced-motion. No one-minute API polling is added.
- Preserve the existing two-day border-only state, deadline calculations, event-color left stripe, manual refresh and visible-page three-minute Calendar refresh. No DB/API/TD changes.

## 1.41.0 - 2026-10-01

- Release production-confirmed dev.1–dev.7: opt-in Calendar deadline emphasis, centered period, single-row toolbar and quiet manual/three-minute refresh; tactical Tower Defense with six stages, browser preparation saves, line-icon visuals, blocked terrain, fast-enemy slow resistance and hit feedback.
- Retain tested dev.7 runtime behavior. Remove unused TD bitmap assets and their license directory.
- Existing V1.40.1 databases require migration 032; applied development databases need no additional SQL.

## 1.41.0-dev.7 - 2026-10-01

- Add a Calendar refresh button and three-minute visible-page polling. Compare existing API range content and replace only changed boards without clearing the display during checks.
- Preserve period/view, retain content on failure, defer replacement during editing/dragging, and reject obsolete navigation responses. No database migration or TD changes.

## 1.41.0-dev.6 - 2026-10-01

- Preserve Calendar event-color stripes by limiting deadline emphasis and pulse to the top/right/bottom edges. Retain timing, focus outlines, reduced motion and layout.
- Keep TD balance and gameplay unchanged. No database migration.

## 1.41.0-dev.5 - 2026-10-01

- Add fixed rock placement restrictions to stages 4–6 and ice slow resistance for fast enemies. Preserve old saved towers on newly blocked cells until sold; Restart applies full restrictions.
- Add brief hit highlights and impact rings with reduced-motion support. Retain attack cadence, save schema and existing stars; no database migration.

## 1.41.0-dev.4 - 2026-10-01

- Increase TD enemy HP by 15% for all enemy types, stages and waves while preserving movement, spawn timing and economy.
- Preserve existing preparation saves and best stars; no database migration or UI changes.

## 1.41.0-dev.3 - 2026-10-01

- Match TD visuals to Wire Defense / Icon Quest with a neutral Theme-aware grid, tower line icons and distinct geometric enemy types.
- Preserve fantasy unit types, rules, preparation checkpoints and dev.2 Calendar layout. No new database migration or bitmap request.

## 1.41.0-dev.2 - 2026-10-01

- Center Calendar period labels across the whole header, including narrow cards.
- Align TD board width, summary values and touch controls with existing Game UI.
- Preserve game rules and saved preparation; no additional database migration from dev.1.

## 1.41.0-dev.1 - 2026-10-01

- Add opt-in Calendar visual deadline emphasis and move the period label into the header for a single-row toolbar.
- Preserve deadline settings across recurrence/occurrence edits, copies and date moves; add migration 032 and fresh-schema columns without changing notification reminders.
- Add independent tactical Tower Defense: six fixed maps, four towers, five enemy types, eight waves, preparation checkpoints and per-stage stars. Bundle Kenney CC0 pixel assets.
- Development preview for user playtesting; no formal release or production deployment.

## 1.40.1 - 2026-10-01

- Release production-confirmed dev1–dev5: grouped Drawer navigation, Account and Settings tabs, consistent Widget headers, Theme-aware notification bell/Memo/notification controls and a compact mobile Page Top button.
- Preserve existing forms, URLs/deep links, Dashboard controls and Game behavior. No database migration, new required configuration or runtime dependency.
- Finalize Application Version / Asset Revision as 1.40.1, retaining tested dev5 runtime code and existing release verification/package workflow.

## 1.40.1-dev.5 - 2026-10-01

- Pair Memo body foreground/background with the selected Theme without changing Memo data, forms or save handlers.
- Make Notification Center helper/empty/error text and its close icon follow the Theme; retain a separate error accent and all existing notification behavior.
- Keep Navbar keyboard focus inside existing controls so its outline is visible within the clipped desktop header.
- Compact Page Top to a 48px arrow-only target on narrow screens with safe-area margins and a 300px scroll threshold. Preserve desktop presentation, main-content focus and reduced-motion behavior; recalculate visibility on resize.
- Retain dev1–dev4, including the Navbar bell fix. No database, API, authentication, game-engine or dependency changes.

## 1.40.1-dev.4 - 2026-10-01

- Refine existing Widget headers through scoped Dashboard CSS only, retaining their 44px height, drag handles, existing markup and event handlers.
- Align titles with bounded single-line ellipsis and a consistent size/weight. Group and separate existing action controls with 36px desktop widths and 44px widths for touch/narrow screens.
- Keep action icons in the existing header color, visible keyboard focus inside the header, and a bounded Mail unread badge. Preserve header-specific controls and unrelated body/modal/game controls.
- Preserve dev1 Drawer, dev2 Account tabs and dev3 Settings tabs. No DB, API, authentication, JavaScript logic or Widget engine changes.

## 1.40.1-dev.3 - 2026-10-01

- Split the Settings page into Display, Dashboard tabs, User links and RSS Highlight tabs, retaining all fields, output escaping and existing save handlers / API contracts.
- Keep Display and User links in the original single settings form; disclose combined save scope on both save buttons. Keep independent Dashboard-tab and keyword forms.
- Add a Settings-only Bootstrap tab controller with legacy #display / #tabs / #highlight deep links, #links, URL history / Back / Forward and safe scoped hash lookup.
- Consolidate the three application Drawer settings entries into one Settings link on all existing Drawer surfaces. Keep RSS management separate and preserve configured user links, including links to legacy Settings anchors.
- Scope responsive four-column / mobile two-column tabs to Settings. Preserve dev1 Drawer and dev2 Account tabs; no DB, API, authentication or Widget/game changes.

## 1.40.1-dev.2 - 2026-10-01

- Split Dashboard and settings-page Account Settings into Basic, Security and Authentication log tabs. Open Basic first, retaining email/password forms and their original contracts.
- Keep 2FA / Recovery Code / Step-up / session controls inside their original security container. Render the existing escaped audit view separately; preserve the shared renderer's default combined output.
- Keep tabs and close controls visible with scrollable modal content, scoped responsive tab styling, Bootstrap keyboard navigation and Basic-tab reset when reopening.
- Preserve Stock's existing basic account modal, authentication/API/CSRF/owner scope, database and all unrelated settings / Widget behavior.

## 1.40.1-dev.1 - 2026-10-01

- Group the existing Widget catalog under Widget追加, retaining Feed, Information, Utility, Media and Game entries and all existing modal targets / game presets.
- Separate File Library / Remote Files navigation from Dashboard display links; keep RSS管理 and all three settings entry URLs in 管理・設定 until the settings-screen phase.
- Start Widget categories collapsed and use a scoped responsive Drawer layout with inset, fixed-width category arrows, 44px touch targets and readable tile wrapping.
- Inherit the new catalog stylesheet revision from the PHP-versioned Drawer organizer. Preserve existing Bootstrap Offcanvas, modal handoff, logout POST / CSRF, current-page state and mobile user links.
- Account/settings tab layouts and Widget headers remain scheduled for dev2/dev3/dev4. No DB, API or game-engine changes.

## 1.40.0 - 2026-10-01

- Add the minimal shared Game Widget lifecycle and individually loaded Maze Chase, Falling Blocks and English/Japanese Word Tiles modules, reusing widget_type=game and existing owner-scoped configuration/API without new tables.
- Provide keyboard and touch controls, restart/pause/expanded display, Score and widget/user/game-scoped browser Best. Word Tiles also saves board/rack/bag/pending turns and restores independent English/Japanese progress through real settings changes.
- Ship fixed local English SCOWL (43,127 words) and Japanese JMdict reading (40,000 entries) dictionaries with build filters, normalization, attribution and redistribution licenses; no validation API or upstream giant dictionary in the runtime payload.
- Reinitialize Wire Defense after settings refresh and clean detached animation, input/global listeners and the last removal observer. Preserve existing game mechanics and the other game engines.
- Finalize version/assets, release documentation and Current regressions. Existing 1.39.2 installations require no database migration or configuration changes.

## 1.40.0-dev.7 - 2026-10-01

- Preserve each English/Japanese Word Tiles board, rack, bag, pending tiles, Score and Best when changing language through either settings-save path. Widget deletion still removes both language records in the current owner/widget scope.
- Reinitialize Wire Defense after settings card refresh; cancel animation, remove listeners and disconnect the removal observer when the last Wire card leaves the page. Keep existing gameplay and storage format.
- Add Current settings-state and lifecycle regressions plus desktop/touch browser tests through real production forms with mocked HTTP responses. No database/API/dictionary changes.

## 1.40.0-dev.6 - 2026-09-30

- V1.40-C3: add Word Tiles Japanese using 40,000 filtered JMdict readings, NFKC/katakana normalization and hiragana tiles.
- Reuse original Word rules through a small Japanese adapter; keep English state/rules, separate language Best/state, and lazily share local rules assets.
- Ship CC BY-SA 4.0 attribution/license, deterministic offline dictionary tooling and PC/touch regression checks. No DB/API changes.

## 1.40.0-dev.5 - 2026-09-30

- V1.40-C2: expand Word Tiles English validation to 43,127 fixed words using filtered, pinned SCOWL 2020.12.07 plus all C1 words.
- Load the dictionary only for Word Tiles, share it across widgets, preserve C1 saved state, and add bounded dictionary search.
- Include offline deterministic generation, provenance and full required third-party notices. No DB/API or existing engine changes.

## 1.40.0-dev.4 - 2026-09-30

- V1.40-C1: add original solo Word Tiles with a 9×9 board, seven-tile rack, connected horizontal/vertical words and score.
- Use a small hand-maintained fixed English starter list, without external dictionary/API calls; C2/C3 remain separate.
- Save and validate board, rack, pool, pending placements and score per browser/user/widget; reuse existing Game APIs and shell.
- Cover word/crossword rules, saved-state validation, PC/touch and existing games; no database change.

## 1.40.0-dev.3 - 2026-09-30

- V1.40-B: add local Falling Blocks with seven shapes, rotation, soft/hard drop, line scoring and levels.
- Reuse the Game Widget shell, lazy loading, Restart/Pause, expansion, browser Best storage and owner-scoped APIs.
- Add keyboard and accessible touch buttons, with deterministic engine and PC/smartphone regression coverage.
- Preserve Maze Chase, legacy Game engines and database schema; formal V1.40.0 remains pending.

## 1.40.0-dev.2 - 2026-09-30

- Register Maze Chase in the existing Game Drawer catalog; opening its tile selects Maze Chase in the add modal.
- Bump the asset revision to invalidate the earlier checkpoint cache.
- Cover actual Dashboard/Stock catalog generation and Bootstrap modal transitions at PC and smartphone widths, preserving all seven existing game entries.

## 1.40.0-dev.1 - 2026-09-30

- V1.40-A: add original Maze Chase using the existing Game Widget config and API.
- Add a local lazy module loader, per-widget lifecycle, Restart/Pause, expansion, Best storage and focused keyboard/touch controls.
- Preserve existing Game engines and storage keys; no database migration or external dependency.
- Add focused backend, engine and browser coverage; formal V1.40.0 release remains pending later phases.

## 1.39.2 - 2026-09-29

### Fresh Install and database verification
- Consolidate the Current Fresh Install path so a new empty MySQL / MariaDB database uses `database/schema.sql` once, without applying historical migrations afterward.
- Integrate the Current 27-table schema and post-V1.39.1 columns into the Fresh Install definition, and fix the Calendar reminder SQL fragment found during real-database verification.
- Add read-only `php tools/db_current.php verify` for Current table, high-signal column, index, database-connection and table-prefix checks.
- Keep `tools/db_sb13.php` for Legacy / SB-13 audit and migration verification rather than treating it as the Current Fresh Install verifier.
- Existing installations require no new database migration for V1.39.2.

### Installation, package, and documentation maintenance
- Align the recommended Apache `DocumentRoot=<project>/public` layout with `public/.htaccess` ErrorDocument paths.
- Simplify README, Installation, Update / Migration, Deployment and related documentation so Fresh Install and existing-database upgrade paths are clearly separated.
- Keep the full documentation tree in the Runtime package and include the README-linked `CONTRIBUTING.md`.
- Split Runtime ZIP verification from Complete Source / repository-only test steps so Production Runtime does not require `tests/` or Node.js.

### CI, Actions, and test-suite maintenance
- Update pinned GitHub Actions and move CI / Release Node.js runtime to Node 24.
- Clarify Current versus Historical tests, keep Current behavior/security contracts in the standard gate, and keep historical release/finalization evidence outside normal Current CI.
- Preserve Fresh Install schema, Runtime documentation, package and Current DB verifier contracts in the Current feature gate.
- Repository branch cleanup removes obsolete merged / temporary branches while retaining `main` and the intentional V1.26 rollback safety branch.

### Verification and compatibility
- PHP 8.1 and PHP 8.4 Current CI pass after the Fresh Install finalization changes.
- The consolidated `schema.sql` was additionally verified by a manual one-file import into a real MySQL / MariaDB environment after the Calendar reminder SQL correction.
- No required application configuration, public API contract, credential format, or new Runtime external dependency is introduced.

## 1.39.1 - 2026-09-28

### Account Security correction
- Fix the 24-hour trusted-browser update after a successful TOTP challenge that originated from an existing untrusted Remember Me token.
- Use distinct named placeholders for the verification timestamp and expiry comparison so the update works with the application's native MySQL PDO prepares (`PDO::ATTR_EMULATE_PREPARES => false`).
- Preserve the existing 30-day Remember Me lifetime, 2-hour normal session idle timeout, 12-hour session absolute timeout, and 24-hour trusted-browser window.

### Regression coverage and compatibility
- Extend the Remember/2FA runtime test so its fake PDO rejects duplicate named placeholders like native MySQL prepares.
- Cover the full path from untrusted Remember restoration through pending 2FA completion, trust timestamp persistence, and silent trusted restoration on the next session.
- Add a current contract guard preventing the duplicate-placeholder SQL shape from being reintroduced.
- No database migration, required configuration, UI/API contract, credential format, or new Runtime dependency is introduced.

## 1.39.0 - 2026-09-28

### GitHub / repository hardening
- Pin third-party GitHub Actions used by CI and Release workflows to full commit SHAs and add Dependabot tracking for the `github-actions` ecosystem.
- Keep CI tokens read-only and preserve the protected `main` branch policy, required PHP 8.1 / 8.4 checks, no force-push, and immutable Release flow.

### Dashboard architecture and compatibility
- Extract the shared Dashboard request/session/notice helpers from `public/js/dashboard.js` into `public/js/dashboard-core.js` while preserving the existing controller-facing function contracts.
- Ensure Dashboard, Stock, and Settings entry pages load the shared core before `dashboard.js`, fixing the Stock article-actions menu and preventing the same dependency omission on Settings.
- Fix Notification Center mutation SQL for native PDO prepares by using unique named placeholders for repeated timestamps.
- Keep expanded Calendar event details scrollable inside the modal body so the footer actions remain reachable.

### PHP architecture / security-boundary maintenance
- Keep `app/api/content.php` as a compatibility facade and split Content, Stock, Feed, and Reader actions into responsibility-specific modules without changing public API action names, owner scope, validation, or response contracts.
- Keep `app/reader/reader_full_text.php` as a compatibility facade and split request validation, charset normalization, extraction/sanitization, cache, and service responsibilities into dedicated modules.
- Preserve the shared hardened outbound HTTP / SSRF boundary, Reader image proxy, database schema, and existing application security invariants.

### Release supply-chain hardening
- Split the final Release workflow into a verification/attestation job and a publication job so only the final publication stage receives `contents: write`.
- Generate GitHub Artifact Attestations for both Runtime and Complete Source ZIPs and verify both the SHA-256 sidecars and provenance again after cross-job artifact transfer before tag / GitHub Release publication.
- Document consumer-side `gh attestation verify` commands while retaining secret scan, deterministic package verification, clean-room checks, immutable-tag checks, and main-SHA revalidation.

### Compatibility and release
- No database schema or migration, required application configuration, public API contract, or new Runtime external dependency is introduced by Version 1.39.0.
- Promote the user-verified V1.39 checkpoints and integrated PHP 8.1 / 8.4 regression gates to the formal `1.39.0` release.

## 1.38.0 - 2026-09-27

### Reader Mode
- Add an authenticated Reader modal that presents RSS `content` / `description` in a focused reading layout without changing the normal feed cards.
- Add on-demand Full Text retrieval that resolves the article URL from the authenticated owner's stored feed item rather than accepting an arbitrary client URL.
- Keep Full Text failure isolated from Feed Health and fall back to the RSS body when the upstream article cannot be fetched or extracted.

### Full Text extraction and compatibility
- Reuse the shared hardened HTTP fetch boundary for article retrieval, preserving HTTP(S)-only validation, public-address enforcement, DNS pinning, redirect revalidation, TLS verification, timeout and response-size limits.
- Add lightweight main-body extraction and allowlist sanitization for paragraphs, headings, lists, quotations, code, links, figures and raster images while dropping scripts, styles, forms, frames, media and other active content.
- Normalize declared or detected article encodings to UTF-8 before parsing, including common Japanese encodings, and invalidate older raw-byte Reader cache entries.
- Split Feed and Reader outbound User-Agent settings with `APP_FEED_USER_AGENT` and `APP_READER_USER_AGENT`, retaining `APP_HTTP_USER_AGENT` as the backward-compatible fallback.

### Reader image proxy
- Rewrite Full Text raster-image sources to authenticated same-origin `reader_image.php` URLs backed by user-bound opaque HMAC tokens; source image URLs remain server-side.
- Fetch images through the shared safe HTTP transport, allowlist raster MIME types, validate file signatures, reject SVG, enforce bounded response sizes, and cache validated image bytes outside `public/`.
- Protect private image registry/cache data with user binding, expiry, checksum validation, symlink rejection and atomic writes.
- Fail closed when proxy registration fails instead of falling back to a browser-direct external image request.
- Keep article links directly clickable so external navigation occurs only after an explicit user action.

### Compatibility and release
- Add no database migration, required configuration, credential, or external dependency.
- Preserve existing authentication, owner scope, CSRF, Feed fetch, Feed Health and Dashboard boundaries.
- Promote the production-verified V1.38 development checkpoints to the formal `1.38.0` release and standard Release workflow.

## 1.37.0 - 2026-09-26

### Game Widget: 2048
- Add a 4x4 2048 subtype to the existing Game Widget without introducing a new database model or API endpoint.
- Support Arrow Key / WASD on PC and pointer-swipe controls on Smartphone.
- Show Score and browser-local Best Score, with New Game and Restart actions.
- Add a lightweight directional move animation while respecting `prefers-reduced-motion`.
- Keep gameplay entirely local to the browser with no external network request.

### Game Widget: Reversi
- Add an 8x8 Reversi subtype with Player as Black and a local CPU as White.
- Implement legal-move validation, eight-direction flips, pass handling, game-over detection, stone counts, active-turn display, and Restart.
- Support the same board through PC click and Smartphone tap.
- Use a lightweight CPU heuristic based on corner / positional value, flipped stones, opponent mobility, and current stone balance instead of deep search.
- Align the board, discs, legal-move marker, focus state, and responsive layout with the existing flat Bootstrap-derived Game Widget visual language.

### Compatibility and release
- Reuse the existing Game Widget configuration schema and `dashboard_widget` storage model.
- Add no database migration, required configuration, external dependency, or network-backed game service.
- Retain the existing authentication, owner scope, CSRF, validation, Dashboard and Stock integration boundaries.
- Promote the production-verified V1.37 development checkpoints to the formal `1.37.0` release and standard release workflow.

## 1.36.0 - 2026-09-26

### Dashboard Notification Center
- Add an authenticated in-app Notification Center with navbar bell badge, persistent notification records, read / mark-all-read / hide actions, owner scope, CSRF protection, and safe target URLs.
- Keep Notification Center failures isolated from the Dashboard so a notification-side error does not prevent the main application from loading.

### Calendar reminders
- Add reminder choices for Calendar events: none, at event time, 10 minutes, 30 minutes, 1 hour, or 1 day before the event.
- Use 09:00 Asia/Tokyo as the reference time for all-day reminders.
- Extend reminders to recurring series and individual occurrences. Occurrences inherit the series reminder, moved occurrences reschedule from their effective start, cancellation removes only the pending occurrence reminder, and restore recreates it.
- Preserve already-due notification history and use stable occurrence source keys to avoid duplicate materialization.
- Keep reminder synchronization bounded to a rolling window and reuse the existing Calendar projection / exception model without a new occurrence-reminder table.

### Calendar and Dashboard usability
- Preserve the existing event duration when a start date or start time is moved, including multi-day and cross-midnight events; a user-edited end becomes the new duration baseline.
- Add client-side minimum constraints so end date/time cannot be selected before the effective start range.
- Rework Calendar add/edit dialogs to use a wider internally scrollable layout on larger screens and a single-column Smartphone layout without removing features.
- Keep URL and Memo under an expandable Details section that opens automatically when existing content is present, compact recurrence / occurrence controls, and reduce the initial Memo height.
- Keep the Dashboard navbar visible while scrolling with sticky positioning below modal / offcanvas layers.

### Database, compatibility, and release
- Add additive migration `030_v1_36_notification_center.sql` for the Notification Center table and `031_v1_36_calendar_reminder.sql` for the Calendar reminder setting; apply them in numeric order to existing databases.
- Integrate the notification table and Calendar reminder column into `database/schema.sql` for fresh installations.
- Preserve existing Calendar events, recurrence / occurrence exceptions, authentication, owner scope, CSRF, Mail, RSS, and other Dashboard functionality.
- No new required configuration, external dependency, background cron, web push, or email notification delivery is introduced.
- Promote the production-verified V1.36 checkpoints to the formal `1.36.0` release and standard release workflow.

## 1.35.4 - 2026-09-25

### RSS error diagnostics
- Map the existing RSS transport and parser results into six public categories: URL/security blocking, DNS/connection failure, timeout/temporary failure, HTTP rejection/rate limiting, invalid Feed format, and local RSS Reader server failure.
- Show only the six allow-listed messages in RSS Cards while retaining the current generic fallback for unknown API/provider text.
- Translate persisted Feed Health failures into the same safe category and Japanese guidance without exposing raw cURL/provider messages.
- Preserve the existing safe fetch boundary, DNS pinning, TLS verification, response limits, Retry/Retry-After, Cache, stale-on-error, Feed Health persistence and parser behavior.

### Mail error diagnostics
- Replace the single Mail credential re-entry response with fixed, actionable reason codes for missing or invalid encryption keys, key mismatch, damaged encrypted data, OAuth reconnection, expired or mismatched OAuth state, denied or incomplete Google authorization, Google timeout/TLS/response failures, invalid OAuth server configuration, and Mail storage failure.
- Preserve separate IMAP, SMTP, validation, disabled-account, folder and attachment failures while returning clearer Japanese guidance from the existing API boundary.
- Distinguish a successful send followed by a Sent-folder save failure and warn when an uncertain save must not be retried automatically.
- Add a safe 12-character reference to unexpected Mail and OAuth callback failures without logging provider messages, credentials, tokens, authorization codes, or passwords.

### Compatibility
- No database migration, required configuration, external dependency, endpoint or credential format change is introduced.
- Existing credential encryption, OAuth PKCE, IMAP/SMTP behavior, RSS fetching, retry/cache behavior, and Feed parsing remain unchanged; this release refines error classification and presentation.

## 1.35.3 - 2026-09-24

### Documentation maintenance
- Align README current capabilities, frontend dependencies, roadmap wording, and GitHub Actions description with the implemented repository state.
- Record Gmail OAuth2, received/Sent attachment download, 24-hour trusted 2FA browsers, adjacent-month Calendar entries, Calendar partial refresh, and Remote Editor line numbers as established behavior.

### Asset revision centralization
- Keep `app/version.php` as the single asset-revision input and derive dynamically loaded Calendar, Camera streaming, and RSS management child asset URLs from their PHP-versioned entry script.
- Remove 51 copied release markers from dynamic JavaScript/CSS references while preserving dependency order, bounded retry behavior, duplicate-load markers, and revision-free fallback behavior.
- Add static and runtime contracts for revision propagation, unsupported-token rejection, query isolation, missing-revision fallback, and loader ordering.

### Compatibility
- No database migration, required configuration, dependency, endpoint, credential, or application feature change is introduced.
- Production verification completed for Dashboard and Calendar operation after applying the V1.35.3 checkpoint.

## 1.35.2 - 2026-09-22

### Calendar event partial refresh
- Replace the full Dashboard reload after ordinary and recurring-series event creation, update and deletion with the existing Calendar projection refresh path.
- Close the completed event modal, show the existing success notice, and refresh every visible Calendar card plus the upcoming-event projection without disturbing other Dashboard state.

### Compatibility
- Calendar Widget creation, setting changes and deletion intentionally retain their existing full-page reload because they change Dashboard structure.
- Existing occurrence-only operations and desktop date Drag & Drop retain their partial-refresh behavior.
- No database migration, required configuration, dependency, endpoint or credential change is introduced.
- Production verification completed for ordinary event creation, update and deletion without a full Dashboard reload.

## 1.35.1 - 2026-09-22

### Calendar and Remote Editor usability
- Show the dates, events, cancelled occurrences, holidays and Tasks in the visible previous/next-month cells while retaining a dimmed adjacent-month treatment.
- Request only the complete 28/35/42-day visible month grid through the existing bounded Calendar range API; keep the toolbar label anchored to the selected month.
- Focus the add-event title after its modal opens only when the primary input supports hover and a fine pointer, avoiding automatic Smartphone software-keyboard display.
- Add synchronized, visual-only line numbers to the Remote Text Editor without changing textarea content, Base64 save transport, conflict detection, line endings or UTF-8 BOM handling.

### Compatibility
- No database migration, required configuration, dependency, endpoint or credential change is introduced.
- Existing owner scope, CSRF, output escaping, Calendar range limits and Remote Editor security boundaries remain unchanged.
- Production verification completed for adjacent-month Calendar entries, PC title focus, Smartphone keyboard avoidance, and Remote Editor line-number behavior.

## 1.35.0 - 2026-09-17

### Gmail OAuth2 and Mail Widget
- Add Google OAuth 2.0 Authorization Code + PKCE support, encrypted refresh-token storage, and short-lived XOAUTH2 credentials for Gmail IMAP/SMTP.
- Reuse valid access tokens within the session, remove duplicate folder-switch connections, make UID lookup semantics explicit, and align client waits with server-side mail operations.
- Normalize Gmail IMAP UID search results numerically before applying the 5/10-message display limit so the newest messages are selected consistently.
- Allow the Google OAuth callback in `public/.htaccess` while retaining the existing authentication, CSRF, owner, TLS, and secret-handling boundaries.
- Verify Gmail connection, current/new message listing, body display, folder switching, compose, reply, Sent storage, and inbound/outbound attachments in the production environment.

### Cursor Field, account security, and CI
- Add the visual-only Cursor Field effect without scoring, persistence, network access, or new dependencies.
- Add an exact 24-hour trusted-browser token for successful 2FA; existing tokens remain untrusted until the next successful 2FA challenge.
- Add `tests/run-ci.sh` as the common local and GitHub Actions regression gate.

### Database and release
- Add additive migrations `028_mail_google_oauth.sql` and `029_account_2fa_trust.sql`; existing password-based mail accounts, credentials, Remember-token expiry, and user data remain unchanged.
- Promote the tested V1.35 development checkpoints to the formal `1.35.0` release and standard release workflow.

## 1.34.2 - 2026-09-14

### Display and interaction improvements
- Made Smartphone Bootstrap modal content/body/footer use an opaque active-theme background.
- Added Calendar copy-to-new for ordinary events, individual occurrences and recurring series through the existing creation flow.
- Added desktop date Drag & Drop for ordinary events and individual recurring occurrences, preserving duration and other event fields.
- Refresh only the affected Calendar card after a move; retain 409 occurrence conflict resynchronization and repeated-drag binding after redraw.
- Allow native page scrolling over Dashboard cards while preserving internal scroll areas.
- Use Bootstrap 5.3 `btn-close` with `data-bs-theme="dark"` for dark modal headers in Dashboard, Stock, Settings and dynamically created Widget dialogs.

### Release readiness / compatibility
- Synchronize application version, label, asset revision and A–E contracts to `1.34.2`, with the current PHP 8.1 / 8.4 regression gates retained.
- Preserve existing functionality, including received/Sent Mail attachments restored in V1.34.1, and all existing authentication, owner scope, CSRF and validation boundaries.
- No DB migration, API change, mandatory configuration, secret or dependency is introduced.
- Final metadata prepares this branch for approval; merge, immutable tag creation and GitHub Release publication remain separate pending actions.

## 1.34.1 - 2026-09-11

### Mail received attachments correction
- Restored the existing received/Sent attachment list and download backend that had been mistakenly disabled during V1.34.0 final release preparation.
- Preserved the existing Mail UI/API routes, owner/folder scope, IMAP SSRF/DNS-pinning/TLS boundaries, filename/content-type sanitization, and bounded attachment size handling.
- No database migration, mandatory configuration or secret change is required for this correction release.

## 1.34.0 - 2026-09-11

### Mail Send / Reply / Sent
- Added bounded SMTP settings to each Mail Account with 465 SSL/TLS or 587 STARTTLS, optional encrypted separate SMTP credentials, From Address/Name, and a connection/authentication test that sends no message.
- Added Plain Text Compose and Reply, including Reply-To preference, validated threading headers, and a visible send-progress state.
- Added Sent save modes Auto / Server / RSS Reader. Auto checks immediately, after 1 second, and after a further 2 seconds before bounded IMAP APPEND fallback; SMTP is never resent because Sent storage failed.

### Attachments
- Added outbound attachments for Compose and Reply: up to 5 files, 10 MiB per file and 20 MiB total, with malformed upload, dangerous executable/script extension, and clearly dangerous MIME rejection.
- Received/Sent attachment display and download are intentionally deferred beyond V1.34.

### Security / compatibility
- Preserved Authentication, Session, CSRF, owner scope, IMAP/SMTP SSRF validation and validated-IP pinning, TLS verification, input validation and existing read-only IMAP list/search/body behavior.
- Bundled the required PHPMailer 7.1.1 subset with its upstream LICENSE. OAuthTokenProvider preparation is present, but OAuth2 authentication itself is not implemented.

### Database / finalization
- Added additive/idempotent migrations `026_v1_34_mail_smtp.sql` and `027_v1_34_mail_sent_save_mode.sql`. Existing Mail Accounts remain SMTP-disabled until configured; Sent mode defaults to `auto`.
- Production checkpoint verification completed for SMTP send, Reply, Sent handling and outbound attachments before formal release.
- Promoted the V1.34 Mail contract into the current feature suite and finalized application/asset revision at `1.34.0`.

## 1.33.1 - 2026-09-09

### Remote Files
- Added multiple file selection to the Remote Files Upload dialog.
- Uploads selected files sequentially through the existing single-file endpoint, preserving per-request CSRF refresh, same-origin credentials, owner scope and server-side validation.
- Reports successful and failed files together and continues the queue after an individual failure; duplicate submissions are disabled while processing.

### Compatibility
- No database migration, configuration, secret, public API contract or existing single-file server behavior changed.

## 1.33.0 - 2026-09-09

### Calendar Enhancement
- Finalized the five-color Calendar, shared date-range and occurrence identity, occurrence-only recurring-event exceptions, connected multi-day month bars, and day/week/month views verified through the V1.33 RC cycle.
- Retained existing `red` / `blue` / `green` data, series-wide operations, owner scope, CSRF, output escaping, PDO parameterization and all V1.32 authentication boundaries.

### Finalization
- Promoted the accepted RC2 source and immutable asset revision to formal `1.33.0` without adding new Calendar behavior.
- Retained bounded, dependency-ordered Dashboard JavaScript loading, ordered stylesheet batches and a single static-asset retry; API mutations remain non-retried.
- Kept Migration 025 additive and one-time, with no destructive change and no new required configuration or secret.
- Deferred schedule copy and Calendar Drag & Drop to a later version with their design constraints recorded separately.

## 1.33.0-RC2 - 2026-09-09

### Asset loading stabilization
- Kept the V1.33 Calendar feature scope and UI unchanged while replacing the Dashboard dynamic asset burst with an ordered JavaScript queue.
- Starts stylesheets in small declaration-order batches so their cascade remains stable without issuing every cold-cache request at once.
- Retries a failed JavaScript or stylesheet request once after a bounded delay; update/create/delete API requests are not automatically retried.
- Advanced the application and immutable asset revision to `1.33.0-RC2` so RC1 browser caches cannot retain the previous loader.

## 1.33.0-RC1 - 2026-09-09

### Calendar Enhancement
- Expanded existing Calendar colors from three to five while preserving stored `red` / `blue` / `green` values; added accessible `yellow` and `purple` presentation for light and dark themes.
- Unified single-day, multi-day and recurring occurrence ranges so month, week and day views share the same owner-scoped event identity and inclusive date semantics.
- Added occurrence-only edit, delete and restore for recurring events through an additive exception record; series edit/delete remains available and “this and following” remains deferred.
- Added visually connected multi-day bars in month view, including week-boundary and month-boundary continuation states.
- Added day/week/month view switching, timed placement in day/week timelines and a compact responsive Calendar toolbar.

### Database / security / compatibility
- Added additive Migration `025_v1_33_calendar_event_exception.sql` and integrated `calendar_event_exception` into fresh-install `database/schema.sql`; no existing table or event row is dropped or rewritten.
- Preserved Authentication, owner scope, CSRF, XSS escaping, PDO parameterization, input validation, Session, Step-up Authentication, 2FA, Recovery Code, Session Registry and Authentication Security Audit Log boundaries.
- Preserved existing event dates, recurrence rules, colors and API behavior; exception-aware fields and view metadata are additive.

### Finalization
- Promoted V1.33 Calendar PHP, HTTP, DOM, JavaScript and static contracts into the current feature runner.
- Prepared `1.33.0-RC1` as the V1.33-H production-verification candidate. It is not the formal `v1.33.0` release.
- Recorded schedule copy and schedule Drag & Drop as post-V1.33 improvements, with recurring-event scope confirmation, conflict handling and mobile fallback required before implementation.

## 1.32.0 - 2026-09-07

### Account Security
- Added TOTP-based 2FA enrollment and login verification using a dedicated server-side encryption key for TOTP secrets.
- Added one-time Recovery Codes stored only as password hashes, with bounded generation/regeneration and one-time consumption.
- Added shared Step-up Authentication for sensitive Account Security actions with a short configurable validity window.
- Added owner-scoped Session Management backed by a registry token hash while keeping PHP session contents filesystem-backed.
- Added bounded Authentication Security Activity logging for login, 2FA, Recovery Code, Step-up, account changes, Session revocation and Logout events.

### Security / privacy
- Kept Passwords, TOTP values, Recovery Codes, TOTP secrets, encryption keys and full PHP Session identifiers out of the Security Activity log.
- Stores only a privacy-bounded Browser/platform label and a keyed digest of `REMOTE_ADDR`; raw IP addresses and full User-Agent strings are not stored in the audit table.
- Preserved CSRF, login/2FA throttling, session fixation prevention, Remember Me boundaries, owner scope and sensitive-operation Step-up checks.
- Session Registry and Audit Log database failures are handled so an absent optional audit table does not itself turn authentication into a 500; required Session Registry migration remains a deployment prerequisite.

### Database / configuration
- Added additive Migration `022_v1_32_auth_2fa.sql` for `auth_totp` and `auth_recovery_code`.
- Added additive Migration `023_v1_32_auth_session.sql` for Session Management.
- Added additive Migration `024_v1_32_auth_audit_log.sql` for Authentication Security Activity.
- Integrated all four V1.32 Account Security tables into `database/schema.sql` for fresh installs.
- Added `APP_TOTP_SECRET_KEY_ID`, `APP_TOTP_SECRET_KEY_B64`, `APP_TOTP_ISSUER`, V1.32 2FA rate-limit settings and `AUTH_STEP_UP_TIMEOUT` examples. Existing TOTP encryption keys must not be replaced after enrollment.

### Finalization / verification
- Promoted V1.32 TOTP, Recovery Code, Step-up, Session Registry and Authentication Audit contracts into the version-neutral current feature suite.
- Repaired legacy current-test fixtures that assumed pre-V1.32 authentication/session behavior without weakening the production security boundary.
- V1.32-G Session Management, V1.32-H Security Audit Log and V1.32-I RC1 completed production smoke verification before formal release.
- Final publication is gated by the generic GitHub Release workflow, including PHP 8.1/8.4 regression, release-ready validation, secret scan, deterministic package verification and clean-room checks before the immutable `v1.32.0` tag.

## 1.31.0 - 2026-09-04

### Remote Permissions
- Added best-effort Unix permission display and preset-only chmod controls to the authenticated owner-scoped Remote File Manager.
- Added the optional `RemotePermissionProvider` capability boundary plus permission capability/chmod API actions without widening the common Remote provider contract.
- Added File presets `600` / `640` / `644` and Directory presets `700` / `750` / `755`; free-form and special-bit chmod are not exposed.

### FTP / FTPS / SFTP behavior
- Kept MLSD as the authoritative FTP/FTPS listing and now reads `UNIX.mode` when available; when permission metadata is absent, a best-effort Unix LIST supplements permission only and does not replace MLSD name/size/time/type data.
- FTP/FTPS `SITE CHMOD` accepts only 2xx as success, maps 500/502/504 to unsupported, and keeps 550 as a target/user-specific denial rather than disabling chmod for the whole connection.
- Hardened SFTP quote paths used by chmod, mkdir, rename and delete so spaces and quote characters remain bounded to the intended Remote path.

### Security / finalization
- Preserved authentication, CSRF, owner scope, Base Path confinement, control-character/traversal rejection, server-side safe-path checks, known-symlink rejection and strict three-digit octal validation.
- Added no database migration, schema change, or new required secret/configuration; existing Remote credential/private-key/known_hosts boundaries remain unchanged.
- Promoted V1.31 permission contracts into the durable current feature regression suite and retained the generic PHP 8.1/8.4 CI and Release gates.
- Production FTPS verification confirmed permission enrichment and actual server-side `SITE CHMOD` changes. Final production SFTP endpoint verification is not claimed; SFTP behavior is covered by focused and final automated tests.

## 1.30.0 - 2026-09-03

### Remote Text Editor
- Added an authenticated owner-scoped Remote Text Editor on top of the V1.29 Remote File Manager for `txt`, `md`, `csv`, `json`, `xml`, `html`, `htm`, `css`, `js`, `php`, `ini`, `conf`, `yml`, and `yaml`.
- Added bounded UTF-8 reads and saves with a default 512 KiB editor ceiling, raw-byte SHA-256 metadata, UTF-8 BOM awareness, and LF/CRLF preservation for supported source files.
- Added a dedicated responsive editor UI with dirty state, Save/Reload controls, Ctrl/Cmd+S, safe return to the previous Remote connection/directory, and explicit conflict recovery.

### Save / conflict safety
- Added optimistic SHA-256 conflict checks before staging and again before replacement; stale editors stop with HTTP 409 and never expose a force-overwrite bypass.
- Added random same-directory staged saves, bounded read-back verification, best-effort staged cleanup, and zero-byte save support through the common provider contract.
- Added Base64 JSON transport for editor text so hosting WAF/ModSecurity rules do not need to be disabled for PHP/HTML/JS source saves; Base64 is transport encoding, not encryption.
- Kept the editor protocol-neutral across FTP, explicit FTPS, SFTP, and HTTPS WebDAV. Atomic replacement and Remote file locking are not claimed.

### UI / compatibility / deployment
- Differentiated Remote Files action icons and file-type icons by shape plus color while keeping filename, title, and aria-label cues.
- Improved narrow/mobile editor behavior and retained spellcheck/autocomplete/autocapitalize hardening and 44px coarse-pointer targets.
- Added the private `var/remote-tmp/.gitkeep` placeholder while keeping actual temp contents ignored/private; production temp storage must remain writable by PHP and outside `public/`.
- No V1.30 database migration, provider schema change, or new required credential/secret is introduced. Existing V1.29 Remote configuration remains in force.

### Finalization
- Promoted durable V1.30 Remote Text Editor contracts into the current feature regression suite.
- Finalized `APP_VERSION`, visible label, and `APP_ASSET_REVISION` at `1.30.0`.
- Retained the generic PHP 8.1/8.4 CI and Release gates, deterministic Runtime/Complete packages, secret scan, and clean-room verification before immutable tag publication.

## 1.29.0 - 2026-09-01

### Remote File Manager
- Added authenticated owner-scoped Remote File Manager support for FTP, explicit FTPS, SFTP and HTTPS WebDAV.
- Added connection registration/test, directory navigation/listing, upload/download, mkdir, rename/move, delete and refresh.
- Added Remote -> File Library and File Library -> Remote transfer paths plus bounded Image/PDF/TXT/CSV preview reuse.
- Grouped new backend code under `app/remote_file/` and kept public Remote endpoints explicitly allowlisted.

### Security / deployment
- Added Migration `021_v1_29_remote_connection.sql` for owner-scoped Remote connection metadata and an authenticated-ciphertext credential envelope.
- Added Sodium XChaCha20-Poly1305 AEAD credential encryption with owner/connection-bound AAD; the encryption key remains outside the database and repository.
- Added host/port validation, DNS answer validation/pinning, DNS-rebinding controls, public-IP default policy, explicit administrator CIDR allowlist for private networks, and permanent loopback/link-local denial.
- Added Base Path confinement, traversal rejection, bounded transfer/temp storage, symbolic-link/unknown-entry fail-closed checks where server metadata permits, and same-origin/base-path WebDAV redirect validation.
- SFTP requires verified `known_hosts`; FTPS/WebDAV keep peer/hostname TLS verification enabled. Plain FTP remains visibly marked as unencrypted.
- Added `tools/remote_file_env_check.php` to validate cURL protocol capability, SimpleXML/Sodium/OpenSSL availability, credential-key shape and private temp-directory readiness without printing secrets.

### Finalization
- Hardened password/private-key form serialization and client-side required-credential checks after production checkpoint testing.
- Finalized `APP_VERSION`, visible label, active asset revision and dynamic V1.29 asset keys at `1.29.0`.
- Added V1.29 Remote File Manager contracts to the durable current feature suite and retained the generic PHP 8.1/8.4 CI/Release gates.

# Changelog

## 1.28.0 - 2026-08-31

- Extended the authenticated V1.27 File Library without changing its metadata-only database schema or private-storage boundary.
- Added File Detail for original filename, MIME, extension, size, upload time, numeric file id, and image dimensions when available; stored physical names, owner ids, and filesystem paths are not returned.
- Added protected PDF preview for validated PDF files using the browser-native viewer; no PDF.js, CDN dependency, server PDF parser, or arbitrary path input is added.
- Added UTF-8 TXT Preview bounded to 64 KiB and 300 lines; UTF-8 BOM is accepted and invalid encoding fails closed while full download remains available.
- Added UTF-8 CSV Preview bounded to 512 KiB, 50 data rows, 30 columns, and 64 KiB per logical record using bounded `fgetcsv` parsing.
- Rendered TXT/CSV dynamic content as text rather than HTML and kept preview/detail access authenticated, owner-scoped, private-path resolved, and revalidated at serve time.
- Polished File Library actions and Modals for Smartphone/narrow layouts, including touch-friendly four-action 2x2 presentation and long filename/metadata wrapping.
- Removed development phase badges from current File Library/RSS Management UI while retaining the central application version marker.
- ZIP remains download-only and is never opened, extracted, or executed by the application.
- No V1.28 database migration, schema change, new required secret, environment variable, or permission change is introduced.
- Finalized application and active public asset revision markers at 1.28.0.

## 1.27.0 - 2026-08-30

- Expanded article URL tracking-parameter cleanup while leaving registered Feed URLs unchanged.
- Normalized remaining Dashboard header/touch targets without changing the established grid or drag-and-drop model.
- Added authenticated secure file upload backed by private `var/uploads/` storage and owner-scoped metadata.
- Added the `/file-library` page with 24-item pagination, responsive cards, thumbnails, download, delete, upload progress, and drag-and-drop file selection.
- Added an in-page Bootstrap Image Viewer that uses the existing authenticated owner-scoped content endpoint rather than exposing physical paths.
- Default per-file upload limit is 10 MiB; allowed types are JPEG, PNG, GIF, WebP, PDF, TXT, CSV, and ZIP.
- Browser MIME is not trusted. Server Fileinfo plus image/content/signature validation is authoritative; physical names use 256-bit random values.
- ZIP files are stored/downloaded only and are never extracted or executed by the application.
- Added Migration `020_v1_27_user_files.sql`; the fresh-install schema contains the same metadata-only `user_file` table contract.
- Preserved authentication, CSRF, owner scope, deny-by-default public PHP endpoints, `nosniff`, same-origin resource policy, restrictive CSP, and private-path non-disclosure.
- Finalized application and public asset revision markers at 1.27.0.

## 1.26.0 - 2026-08-30

- Added the Dashboard Information Board Widget for All RSS or a specific owner-scoped Feed.
- NEWS and the current article title remain fixed while only the sanitized RSS summary scrolls right-to-left.
- Added 5/10/20 item limits, slow/normal/fast speed, summary ON/OFF, previous/next navigation, source/date/count footer, NEXT preview, and summary progress.
- Uses existing RSS description/content only, bounded by the existing 4096-character RSS safety ceiling; no article-page scraping or secondary article fetch is added.
- Preserved reduced-motion, hover/focus/touch/page-hidden pause behavior, and aligned the Information Board header with the existing 44px Dashboard header/touch targets.
- Finalized application and asset revision markers at 1.26.0.
- Existing authentication, authorization, CSRF, owner-scope, SSRF-safe Feed retrieval, and text-sanitization boundaries are preserved.
- No database migration or new required secret/configuration is introduced.

## 1.25.0 - 2026-08-28

### Calendar event details
- Extended the existing Calendar event model with all-day/timed scheduling, optional start/end time, and an optional related HTTP/HTTPS URL without introducing server-side URL fetching.
- Kept existing events all-day by default and retained the existing Calendar / Task separation.
- Reused the existing Calendar create/edit transaction path and color handling rather than adding a parallel Event implementation.

### Recurrence
- Added `none` / `daily` / `weekly` / `monthly` / `yearly` recurrence with optional repeat-until date.
- Kept V1.25 recurrence edits/deletes at series level and intentionally deferred per-occurrence exceptions.
- Added explicit owner scope and recurrence resource bounds, including active-series and month-expansion limits.

### RSS / Stock to Calendar
- Added `Calendarへ追加` to the shared article actions menu for RSS and Stock.
- Article title and URL pre-fill the existing Calendar registration modal without auto-saving.
- Calendar creation does not change processed / important / archived / Stock解除 state and does not create a hard relation to the source item.

### Today / upcoming / Smartphone
- Polished the existing Today flow, current-day emphasis, focus behavior, and Smartphone Calendar layout.
- Added a server-derived 14-day upcoming list bounded to eight events, with three items shown initially and `もっと見る` / `閉じる` controls.
- Corrected Calendar modal focus handling so a focused descendant is blurred before Bootstrap hides the modal and focus is restored only after it is fully hidden.
- Reduced month-switch layout shift by temporarily holding the current Calendar grid height while asynchronous redraw completes.

### Database / Security
- Added `018_v1_25_calendar_event_time_url.sql` for all-day/time/URL columns and `019_v1_25_calendar_recurrence.sql` for recurrence columns; existing V1.24 installations apply them in numeric order after backup.
- Integrated Migrations 018/019 into the fresh-install schema together with the existing integrated 013/017 state.
- Calendar recurrence/upcoming operations remain authenticated POST + CSRF + request-size limited, fixed-action allowlisted, and owner-scoped.
- Calendar URLs are stored/validated only; no new SSRF fetch path, external Calendar credential, reminder scheduler, or required secret was added.

### Release verification
- Promoted V1.25 B-F/R3 Calendar contracts into the current CI/release feature suite.
- Finalized `APP_VERSION`, visible label, `APP_ASSET_REVISION`, and all V1.25 staged Calendar asset keys to `1.25.0`.
- Formal release uses the generic full regression, compatibility, security, version/dependency hygiene, deterministic package, clean-room, and secret-scan gates before tag publication.

## 1.24.0 - 2026-08-27

### Memo
- Kept long Memo content inside the selected Dashboard Widget Height so only the Memo body scrolls instead of enlarging the Grid row.
- Added live `current/4000` character counters to Dashboard Memo, register, and edit UI while preserving the existing 4000-character server validation limit.

### Stock state workflow
- Added independent `stock_processed`, `stock_important`, and `stock_archived` states while keeping `stock_flag` dedicated to Stock解除.
- Added owner-scoped state list/update controls for 未処理／処理済み, 通常／重要, and Archive／Archive済み.
- Default Stock list now excludes archived rows; processed, important, and Archive filters coexist with existing text search, Stock Tags, sorting, and pagination.
- Added current-page selection and bulk state updates for processed/unprocessed, important/normal, and archive/unarchive. Bulk Stock解除 is intentionally not added.
- Added responsive Smartphone presentation and retained touch-friendly controls.

### Database / Security
- Added `017_v1_24_stock_state.sql` for existing installations and integrated the same Stock state columns/index into the fresh-install `database/schema.sql`.
- State API operations remain authenticated POST + CSRF, owner-scoped, active-Stock-only, fixed-state allowlisted, and transactionally all-or-nothing for bulk requests.
- Bulk submitted IDs are positive integers, deduplicated, and capped at 100 raw IDs; mixed-owner/unavailable requests do not partially update.
- Invalid Stock filter values are converted to fixed safe defaults rather than interpolated into SQL.
- No new required secret or external API credential is introduced.

### Release verification
- Promoted V1.24 Memo and Stock feature contracts into the current CI/release feature suite.
- Finalized `APP_VERSION`, visible label, and immutable public asset revision to `1.24.0`.
- Formal release uses the generic full regression, security, deterministic package, clean-room, and secret-scan gates before tag publication.

## 1.23.0 - 2026-08-27

### Repository / Documentation
- Removed transient root-level checkpoint handoff documents from the current tree while retaining historical evidence in Git history and release tags.
- Documented the current documentation policy and kept Runtime package scope from expanding through a new archive directory.

### Version / Test maintenance
- Added a shared current-version contract reader and removed current-following test assertions that froze `APP_ASSET_REVISION` to Version 1.22.0.
- Kept feature compatibility gates while removing historical finalization gates from Current CI.
- Added guards against stale current asset keys and version-specific workflow regression.

### GitHub Actions / Release flow
- Reduced active GitHub Actions to `ci.yml` and the generic `release.yml`; Version-specific historical workflows remain available through Git history and release tags.
- Added a manual final Release workflow that accepts explicit `X.Y.Z`, requires release-ready `main`, rechecks the remote `main` SHA before publication, and refuses to overwrite an existing tag on another commit.
- Existing GitHub Releases are left unchanged on rerun.

### Package / Verification
- Parameterized Runtime and Complete Source package builders/verifiers with explicit `--release X.Y.Z` instead of hardcoded release constants.
- Retained deterministic ZIP generation, SHA-256 sidecars/manifests, private/runtime file exclusion, high-signal secret scan, and clean-room package checks.
- No database schema, migration, public API, application feature, UI, or new required configuration/secret changes are introduced in Version 1.23.0.

## 1.22.0 - 2026-08-26

### RSS Management / OPML
- Added `/rss-management` with an RSS list and OPML Import / Export for the authenticated user.
- OPML import validates XML locally without fetching imported URLs, limits size/feed count/depth, rejects DOCTYPE / ENTITY, and preserves optional feed title, site URL, and category path metadata.
- Existing feed fetches may fill a blank metadata title from the successfully parsed channel title without an extra outbound request.

### Feed Health
- Added per-feed health state derived from owned content: last check / success, latest article date, HTTP result, failure reason/count, redirect state, and effective URL.
- Manual recheck reuses the stored owned feed URL and the existing SSRF-safe feed pipeline; arbitrary request URLs are not accepted.

### RSS Rules
- Added owner-scoped RSS Rules with ordered conditions and explicit match mode / action.
- Integrated server-evaluated article actions for Highlight, Hide, Stock, and Task while retaining existing Article Actions and ownership boundaries.
- Rule condition rows do not duplicate user ownership; ownership is derived from the parent rule.

### Database / Security
- Added `014_v1_22_opml_feed_metadata.sql`, `015_v1_22_feed_health.sql`, and `016_v1_22_rss_rules.sql`. Existing databases apply them in numeric order after backup.
- No new required secret or external API credential is introduced.
- Public API authentication, POST/CSRF/request-size/action validation, owner scope, and SSRF-safe feed fetching remain in place.

### Release verification
- V1.22-A/B/C focused gates and V1.22-D integration gate are retained.
- V1.22-E adds the formal 1.22.0 contract, PHP 8.1 / 8.4 regression, historical compatibility gates, source secret scan, deterministic Runtime / Complete Source package verification, and clean-room checks before tag publication.

## 1.21.0 - 2026-08-25

### Drawer / Navigation
- Reorganized the Drawer into DISPLAY, FEED, PRODUCTIVITY, INFORMATION, MEDIA, GAME, SETTINGS, USER LINKS, and ACCOUNT without rebuilding existing actions.
- Kept Mail in PRODUCTIVITY and Camera / Video in MEDIA while preserving their existing dynamic insertion and feature implementations.
- Preserved configured user links for Smartphone while keeping the existing PC Navbar presentation.

### Visual hierarchy
- Added a restrained light-gray Drawer surface, clearer section headers, compact icon tiles, and more visible hover / focus states.
- Kept a single blue Current indicator and removed the similar blue section-header marker after Production review.
- Kept Logout in a restrained Danger treatment.

### Smartphone / Touch
- Kept 44px touch targets, improved Drawer scrolling and dynamic viewport / safe-area handling, and prevented long labels from causing horizontal overflow.
- Kept tall Modals within the Smartphone viewport without changing the existing Offcanvas-to-Modal lifecycle.
- Moved the RSS / Information Widget Catalog accordion chevron slightly inward from the right edge for easier touch operation.

### Compatibility / scope
- Bootstrap 5 Offcanvas and the existing jQuery-assisted behavior remain in place; no unrelated JavaScript modernization was introduced.
- No database schema or migration changes are required for Version 1.21.0.
- No `config/local.php` changes are required.
- File Upload / File Library / Image Viewer, Imgur Widget, and whole-grid Height 2 alignment remain deferred.

### Verification
- V1.21-A/B/C focused and compatibility tests were completed during development.
- Version 1.21.0 finalization runs the full current regression suite, compatibility gates, source secret scan, package verification, and clean-room package checks before release publication.

## RSS Reader Modernization 1.20.1 — 2026-08-25

### Dashboard compact / Memo refresh / Calendar color / Block Collapse

- V1.20.1-A: Widget Drag HandleをCompactな`[=]`表示へ整理し、Runtimeで注入される旧`::before`枠を抑止。Drag / Touch / Keyboard reorderの操作領域は維持。NavbarをDesktop 56px→48pxへCompact化し、coarse pointerの44px操作領域を維持。
- V1.20.1-B: MemoのHeight 1 / 2範囲内で本文だけをScrollさせ、長文によるCard全体の過伸長を抑制。対象Memoだけを`widget.list`で再取得する手動Refreshと未保存編集確認を追加。
- V1.20.1-C: Calendar予定へ`red / blue / green`を追加し、既存予定は`blue`をDefault化。Task期限は既存Priorityを`high=赤 / normal=青 / low=緑`で表示。既存DB向けMigration `013_v1_20_1_calendar_event_color.sql`を追加し、新規Install用`database/schema.sql`にも同Columnを統合。
- V1.20.1-C2: Calendar色専用EndpointをPublic PHP deny-by-default Matrixへ明示追加。POST / Authentication / CSRF / Request Size / Action Allowlist / Owner scopeを維持。
- V1.20.1-D: Game WidgetへBlock Collapseを追加。Canvas + Vanilla JavaScriptでBreak制限、Score / Combo、Chain、Stability、危険域の弱支持Blockずれ、Mouse / Touch / Keyboard操作へ対応。Sound / Network request / Game状態DB保存は追加しない。
- V1.20.1-E: `APP_VERSION` / Label / Asset Revisionを`1.20.1`へ確定し、dynamic Asset cache keyとfresh-install schemaを統合。Current / Compatibility / V1.20.1 Gate、Security / Syntax / Package検証を実施。
- Widget下端の完全統一はDashboard Grid全体へ影響するためV1.20.1では保留し、将来のLayout改善へ分離。
- 新規必須Config / Secretはなし。DB変更は`calendar_event_color`Column 1つのみ。

## RSS Reader Modernization 1.20.0 — 2026-08-23

### Card Header Compact / RSS Typing / Wire Defense / All RSS Recent

- V1.20-B: Dashboard Widget Headerを40pxへCompact化。通常RSS／Search Feedは`thead`内の各Layerも40pxへ揃え、既存操作領域を維持。
- V1.20-C: 通常RSS Cardへ60秒のRSS Typingを追加。Japanese IME、Score／Best、hidden-tab pause、Browser storage fallbackに対応し、Search Feedは対象外。
- V1.20-D: Wire Defenseを追加。六角形＋Server風CORE、クリック地点へのinterceptor missile、着弾爆発／chain、1秒reload gauge、Lives別の緑→Orange→赤、straight／curve／wave routeを実装。
- V1.20-E: 「全RSS新着」を追加。所有RSSだけを既存FeedFetchService経由で取得し、重複source／記事を除外してpublication date順に集約。5／10／20／30件表示に対応。
- V1.20-F: 正式v1.19.0 Complete SourceへB〜Eを統合し`1.20.0-RC1`としてFull Regression／Compatibility／Security／Package Gateを実施。本番環境で主要機能を確認。
- V1.20-G: `APP_VERSION`、Label、Asset Revisionを`1.20.0`へ確定し、Final Package tooling／Release Gate／Documentationを正式版へ昇格。
- DB Table／Column、Migration、SQL、新規必須Config／Secretの追加変更はなし。

## RSS Reader Modernization 1.20.0-RC1 — 2026-08-23

### Card Header Compact / RSS Typing / Wire Defense / All RSS Recent / RC integration

- V1.20-B: Dashboard Widget Headerを40pxへCompact化。通常RSS／Search Feedは`thead`内の各Layerも40pxへ揃え、記事本文・Article Actions等の既存操作領域は維持。
- V1.20-C: 通常RSS CardへRSS Typingを追加。表示済みRSS titleを使う60秒Game、Japanese IME、Score／Best／Round／Miss、hidden-tab pause、localStorage→sessionStorage→memory fallbackに対応。Search Feedは対象外。
- V1.20-D: GameへWire Defenseを追加。COREへ向かうpacketをinterceptor missileで防衛し、1秒Reload gauge、Lives別CORE palette、straight／curve／wave route、Best／Max ChainをBrowser側へ保存。Sound／Network requestは追加しない。
- V1.20-E: RSS Catalogへ「全RSS新着」を追加。所有RSSだけを既存FeedFetchService経由で取得し、重複source／記事を除外してpublication date順に集約。5／10／20／30件表示。既存Search Feedの`dashboard_widget` schemaを再利用しDB Migrationを追加しない。
- V1.20-F: B〜Eを正式v1.19.0 Complete Sourceへ統合し、`APP_VERSION=1.20.0-rc1`、`APP_ASSET_REVISION=1.20.0-rc1`へ切替。動的Asset loaderもRC revisionへ統一。
- Current Full Regression、V1.17／1.17.1／1.17.2／1.18／V1.19 Architecture・Security互換Gate、V1.20専用Game／全RSS新着Test、Syntax／Secret scan／Package integrityをRelease Candidate Gateとして実施。
- DB Table／Column、Migration、SQL、新規必須Config／Secretの追加変更はなし。RCは`publishable=no`で、正式Tag／GitHub Releaseは作成しない。

## RSS Reader Modernization 1.19.0 — 2026-08-22

### Architecture / Security / Documentation Maintenance Release

- `app/api.php`と`app/dashboard_widget.php`をFacade/Coreとして残し、API 4分類・Dashboard Widget 3分類へ責務単位で最小分割。既存API Action / Function contract、DB、公開Endpointを維持。
- Registration IP throttle、Authenticated API request-size guard、CSP `object-src 'none'`、Public PHP endpoint whitelistを追加。
- hls.js 1.6.16のSRI値を実CDN bytesからSHA-384計算して修正し、V1.19 final Asset Revisionを`1.19.0`へ確定。
- Architecture、Public Endpoint Matrix、Deployment/Security Boundary、新機能追加時Security ChecklistをDocumentation化。
- Account Password Formへ非表示`autocomplete="username"`補助Fieldを追加し、BrowserのPassword Form構造警告をCleanup。Raw login emailの保存・表示は追加しない。
- V1.19.0-RC1でCurrent full regression、V1.17～V1.18 compatibility、V1.19 focused/security/package gateを実施し、本番互換確認で目立った機能問題がないことを確認して正式化。
- `APP_VERSION=1.19.0`、`APP_VERSION_LABEL=RSS Reader Modernization 1.19.0`、`APP_ASSET_REVISION=1.19.0`へ確定。
- DB Migration、SQL、新規必須config/secret、主要機能追加はなし。

## RSS Reader Modernization 1.19.0-RC1 — 2026-08-21

- V1.19-B: `app/api.php`と`app/dashboard_widget.php`をFacade/Coreとして残し、API 4分類・Dashboard Widget 3分類へ責務単位で分割。Action名、DB、公開Endpointは維持。
- V1.19-C: 認証済みAPIへ1MiBのrequest size guard、RegistrationへIP単位Throttle、CSPへ`object-src 'none'`、`public/`直下PHPへ明示Whitelistを追加。
- V1.19-C follow-up: hls.js 1.6.16のSRIをBrowser実取得bytesからSHA-384計算して修正。
- V1.19-D: Architecture / Public Endpoint Matrix / Security Boundary / Security Checklistを文書化し、Account Password FormのPassword Manager向けusername hintを追加。
- V1.19-E: `APP_VERSION=1.19.0-rc1`、`APP_ASSET_REVISION=1.19.0-rc1`へ切替。V1.18までの回帰とV1.19 focused/security/package gateをまとめて実行するRelease Candidate工程へ移行。
- DB Migration、SQL、新規必須config/secret、主要機能追加はなし。

## RSS Reader Modernization 1.18.0 — 2026-08-20

### Connection Monitor / latency history / outage state / Release Gate

- DashboardのInformationカテゴリへConnection Monitor Widgetを追加し、Browser／DeviceからこのRSS Reader自身への接続状態を可視化。任意URLや第三者Monitorではなく、同一Originの`connection_probe.php`だけを測定対象とする。
- 軽量GET ProbeはHTTP 204・empty body・no-storeで返し、Session／DB／Application bootstrap／外部通信を通さない。GET以外は405とし、Client IPやLocal IP等の収集は行わない。
- Foregroundでは約5秒間隔で前回Request完了後に次回を予約し、Request overlapを防止。Background tabでは定期Probeを停止し、表示復帰時に即時確認する。
- Connection Monitorを複数配置してもPage内で1本のProbe streamを共有し、Widget数に応じて通信量が増えないようにする。
- 現在Latencyに加え、30秒／60秒／5分のIn-memory履歴、SVG Graph、Avg、Max、HTTP RTT差分を使ったJitter表示を追加。Offline／長時間空白を巨大Latencyとして扱わず、GraphとJitter計算を分断する。
- 2回連続の到達不能でOfflineを確定し、Last Disconnect、進行中Downtime、復旧後Last Downtime、約15秒のRecovered表示を追加。HTTP 500等は到達不能と混同せずProbe Errorとして分離する。
- 品質判定をExcellent（79ms以下）／Good（80–149ms）／Fair（150–299ms）／Slow（300ms以上）／Offlineへ整理。直近5分の成功値中央値をBaselineとして、十分な差が2回連続した場合だけ「通常より遅い」を表示する。
- PC／TabletのHeight 1は主要情報を残したCompact表示、Height 2はBaseline／経路／端末判定を含む詳細表示とし、SmartphoneではHeight差による情報欠落を避ける。Bootstrap／Bootswatch Theme変数へ追従する表示へ調整。
- 履歴、Baseline、切断状態はBrowser memoryだけに保持し、DB／localStorage／sessionStorageへ永続化しない。
- V1.18-Fで外部Internet Probe、固定Google／Cloudflare等へのProbe、任意Probe URL、Speed Test、WebRTC等によるIP探索をV1.18の非対象として固定。
- `APP_VERSION`／`APP_VERSION_LABEL`は`1.18.0`へ確定。実機確認後のCalendar／Dashboard CSS修正を確実に取得させるため、最終Asset Cache keyは`APP_ASSET_REVISION=1.18.0-r2`とし、動的Asset loaderも同じRevisionへ統一。Runtime／Complete package builder・verifier、CI／Release Gate、Release Documentationは1.18.0を対象とする。
- Release前確認で、長時間放置後にRemember MeからSessionを自動復旧した際、開いたままのPageが旧CSRF Tokenを保持してAPI更新が403になるCaseを修正。復旧時だけ旧Tokenを短時間Graceとして受け入れ、API Response Headerから新TokenへPage側を同期する。Remember Meが無効で認証自体が失効した場合は通常のLogin画面へ戻す。
- Smartphone Calendarが`min-width: 500px`を強制してCard幅を超えるCaseを修正。575.98px以下では7列GridをCard幅へ収め、Desktopの狭いCalendarは必要な横OverflowをCard内へ閉じ込める。
- DB Table／Column／Migration、必須config、外部JavaScript Libraryの追加変更はなし。

## RSS Reader Modernization 1.17.2 — 2026-08-19

### X Timeline Widget / Bearer Token guidance / Release Gate

- Dashboardへ上級者向けX Timeline Widgetを追加し、指定した公開X Accountの最近の投稿をRead Onlyで表示。既存`dashboard_widget.widget_config`へ設定を保存し、新規Table／Column／Migrationは追加しない。
- username、3／5／10件表示、Reply／Repostの含有設定、Title／Header color／Width／Height、手動Refreshに対応。
- X API requestはServer側だけで実行し、Browserから`api.x.com`へ直接接続しない。`APP_X_BEARER_TOKEN`はServer-side Secretとして保持し、HTML／JavaScript／API responseへ渡さない。
- X API host固定、TLS検証、bounded timeout、短時間Cache、期限付きstale fallbackを追加し、401／403等の認証・権限Errorをstaleで隠さない。
- X Timeline追加Modalへ「上級者向け機能」の案内を追加し、X Developer Platform、Pay Per Use、Server-side Bearer Tokenが必要なことを明示。
- Bearer Token状態を`missing`／`invalid_format`／`unverified`／`verified`／`auth_failed`へ分離。未設定／Local形式不正ではFrontendとServerの両方で追加を拒否し、HTTP 401を受けた現在Tokenは認証失敗として案内。
- Modal表示だけではX APIへToken検証Requestを送らず、実Timeline取得の結果で接続状態を更新。状態CacheにはSHA-256 fingerprintだけを保存し、Raw Tokenは保存しない。
- X設定変更／削除も全画面Reloadを前提にせず、無関係なYouTube／Clock Timer等の状態を不要に失わない既存V1.17.1契約を維持。
- X本体の「おすすめ / For You」Feed再現とUser Context OAuthを使うHome Timelineは対象外とし、将来課題へ分離。
- `APP_VERSION`、`APP_VERSION_LABEL`、`APP_ASSET_REVISION`を`1.17.2`へ統一。Runtime／Complete builderとVerifier、GitHub Actions Release Gateを1.17.2へ更新し、`var/cache/`全体を配布対象外へ整理。
- X Timelineを利用しない環境では新しい必須Secretはなく、DB Migrationも不要。

## RSS Reader Modernization 1.17.1 — 2026-08-19

### Stability / Session lock / Widget settings update

- 通常API ActionはAuthentication、CSRF、Action validation完了後にfile-backed PHP Session lockを早期解放し、遅い外部I/OによるDashboard API Requestの直列待ちを抑制。Account email／password変更はSession更新のため従来どおりLockを維持。
- Session解放処理をAPIの`Throwable` boundary内へ移し、`session_write_close()`失敗時も通常のJSON 500 responseとReference IDへ収めるよう修正。
- Camera / VideoへSnapshot 12秒、Video metadata 15秒、MJPEG 12秒のClient-side watchdogを追加し、固まった表示を再試行可能な状態へ復旧。
- Mailへ13.5秒、Earthquakeへ10.5秒、Sun / Moonへ6.5秒、Air Qualityへ8.5秒のClient-side watchdogを追加。
- RSS、Clock、Game、Memo、Task、Search Feed、Links、Weather、Earthquake、Sun / Moon、Air Quality、Calendar、Camera / Video、Mailの設定保存を、ページ全体Reloadではなく対象Card中心の更新へ変更。
- WeatherのTitle／色／Width／Heightのみの変更ではDataを再取得せず、地域／表示日数を変更した場合のみ再取得。
- Camera / VideoとMailは対象Widgetだけを再構築し、他Widgetの設定変更で再生中のYouTube iframe等が作り直されて停止する問題を解消。
- Dashboard共通通知をsuccess約2.5秒、info約3秒、danger約6秒で自動消去し、設定更新通知が残り続ける問題を修正。
- hls.js 1.6.16のVersion固定とanonymous CORSを維持したまま、Subresource IntegrityのSHA-384を実配布Assetと一致する値へ修正。
- `APP_VERSION`、`APP_VERSION_LABEL`、`APP_ASSET_REVISION`を`1.17.1`へ統一。
- DB Table／Column、Migration、SQL、必須configの追加変更はなし。
- GitHub Actions PHP 8.1／8.4のCurrent Regression、V1.17 focused tests、V1.17.1 focused tests、およびV1.17.1 Release GateをPASS。

## RSS Reader Modernization 1.17.0 — 2026-08-19

### Camera / Video Widget / Asset revision / Current test policy

- DashboardへCamera / Video Widgetを追加し、既存`dashboard_widget.widget_config`へ設定を保存。新規Table／Column／Migrationは追加しない。
- SnapshotをBrowserのImageとして表示し、手動更新とOFF／10秒／30秒／1分／5分／10分の自動更新、失敗時の直前成功画像維持に対応。
- YouTube watch／live／shorts／embed／youtu.be URLを既知HostとVideo IDで検証し、YouTube標準Playerで表示。
- MP4／WebM等をBrowser標準`<video>`で再生し、MJPEGはImage streamとして直接表示、HLSはNative HLSまたはhls.js 1.6.16で再生。
- hls.jsはVersion固定＋SRI付きで必要時だけ読込み、Apache-2.0 License noticeを追加。
- Auto Source判定へYouTube、Video extension、HLS、MJPEG endpoint、Snapshot画像extensionを追加し、曖昧なURLはSnapshotへ決め打ちせず「判定不能」として手動選択を案内。
- Smartphone向けにCamera / VideoのActionとModal余白を調整し、Width 1〜4／Height 1〜2と既存Drag & Dropを維持。
- 長期`immutable` Cache環境で段階配布Assetが古いまま残る問題に対応するため`APP_ASSET_REVISION`を導入し、正式Releaseでは`1.17.0`へ確定。
- TEST-1／TEST-2でDefault CIを現行Product Contract中心へ整理し、過去Version番号や過去Asset完全一致を固定する履歴Testを通常CIから分離。
- GitHub Actions PHP 8.1／8.4でCurrent Regression＋V1.17 focused testsをPASSし、Production smoke確認後にApplication Versionを`1.17.0`へ確定。
- DB Table／Column、Migration、SQL、必須configの追加変更はなし。

## RSS Reader Modernization 1.16.0 — 2026-08-17

### Calculator / Blind Spot Discovery / Dashboard UI

- UtilityへCalculator Widgetを追加。四則演算、Decimal、Percent、Sign、Backspace、Keyboard操作に対応し、計算はBrowser側のみで行い`eval()`は使用しない。
- Dashboard WidgetのTitle Barを44pxへ揃え、Drag Handleの実操作領域を44pxへ統一。
- InformationへBlind Spot / Discovery Widgetを追加し、20カテゴリ・国内向け40 Feedから普段見ない分野の記事を最大3件表示。
- Blind Spotは直前カテゴリを避け、24時間・最大18件の最近記事履歴で同一記事の連続表示を抑制。既存のSSRF Validation、FeedFetchService、Cache、Parserを再利用。
- Blind Spotの記事概要を「＋／－」で展開し、既存RSSと同じ右端配置へ統一。本文は`content`優先、未取得時は`description`を使用。
- Blind Spotへ既存Article Actionsを接続し、Stock保存、URL Copy、X投稿、Task追加を共通処理で利用。
- Smartphone、Height 1／2、Width 1〜4、Solar／Slateを含むThemeでBlind Spotの操作領域、内部Scroll、Title行数、Focus表示を調整。
- V1.16-F Full RegressionでClock Timer単体runtimeのjQuery非依存契約を確認し、Calculator／Blind Spot追加部をjQuery未定義環境では安全にskipするよう修正。
- DB Table／Column、Migration、SQL、必須configの追加変更はなし。Application Versionを`1.16.0`へ更新。

## RSS Reader Modernization 1.15.0 — 2026-08-16

### Information Widgets / Add Widget Catalog

- DrawerのWidget追加をRSS／Information／Utility／GameのCatalogへ整理し、既存Modal起動契約を維持したまま2列Tile表示へ変更。
- Earthquake Widgetを追加し、気象庁防災情報XMLの高頻度Feed＋長期Feed fallbackから最新地震、最大震度、M、深さ、津波文言を表示。
- Sun / Moon Widgetを追加し、Weatherと同じ地域検索、`date_sun_info()`、Dashboard向け月齢／月相計算で日の出・日の入り・月情報を表示。
- Air Quality / UV Widgetを追加し、Open-Meteo Air Quality APIからUS AQI、PM2.5、PM10、UV Indexを15分Cache＋stale fallback付きで表示。
- Weather／Earthquake／Sun / Moon／Air QualityのLocation Validation、Widget保存、Cache、Frontend状態表示を必要範囲だけ共通化。
- PC／Smartphone、Height 1／2、Solar／Slateを含むBootstrap 5 ThemeでInformation WidgetのHeader、操作領域、本文Scroll、Footer、Modal表示を調整。
- Dashboard空白領域をMouseでClickした際の不要な青いFocus outlineを抑制し、Keyboardの`:focus-visible`表示は維持。
- DB Table／Column、Migration、SQL、必須configの追加変更はなし。Application Versionを`1.15.0`へ更新。

## RSS Reader Modernization 1.14.1 — 2026-08-15

### Bootstrap / Bootswatch Theme alignment

- 通常RSS／Search Feedの記事Titleと概要を`--bs-body-color`／`--bs-body-bg`へ追従させ、Solar／Slate等のDark Themeで本文が同化する問題を修正。
- 記事Actions、Task、Stock、Calendar、Mail、Links、Weather、Clock Timer、Mini Game／Lights Outの中立Surface・補助色・BorderをBootstrap 5 Theme変数へ整理。
- Stock Tag管理PanelやSmartphoneのRSS概要Iconなど、後勝ちしていた固定色もTheme連動へ修正。
- Keyword Highlight、休日／週末、Timer終了、GameのPlayer／敵／宝／Goal、Lights Out ON等の意味を持つ状態色は明示色を維持。
- Solar／Slate専用の中立色上書きを減らし、Bootstrap / Bootswatch 5.3.8のTheme変数を共通契約として利用。
- PHP、JavaScript、HTML、API、DB schema、Migration、必須configの変更はなし。
- Application Versionを`1.14.1`へ更新。

## RSS Reader Modernization 1.14.0 — 2026-08-14

### Version 1.14.0 frontend modernization finalization

- Bootstrap / Bootswatchを4.1.3から5.3.8へ更新し、全8 ThemeをVersion固定Assetへ切替。
- Bootstrap 4時代のData API、Form、Utility、Modal等のmarkupをBootstrap 5へ移行。
- 右メニューのjquery-drawerをBootstrap Offcanvasへ置換し、Drawer→Modal遷移時のBackdrop／Focus競合を回避。
- jquery-drawer、iScroll、standalone Popper、および移行完了後のBootstrap 4旧配布Assetを削除。
- PC／Smartphoneと全8 ThemeでNavbar、Modal、Offcanvas、Stock、Memo、Task、Calendar、Mail、Links、Weatherの表示を調整。
- 通常RSS／Search Feed／各WidgetのCard見出しを`text-bg-*`へ統一し、背景色に応じた文字・Icon色へ自動追従。
- Search Feedの見出し背景色を`tr`ではなく`th`へ適用し、Bootstrap 5 Table背景に隠れる問題を修正。
- jQuery 3.7.1、Font Awesome Free 6.7.2、既存API／DB／Widget仕様を維持。
- Version 1.14でDB schema、Migration、SQL、必須configの追加変更はなし。
- Application Versionを`1.14.0`へ確定し、Release package builder／verifierとDependency／Release Documentationを現行構成へ更新。

## RSS Reader Modernization 1.13.0 — 2026-08-14

### Version 1.13.0 structure / performance / security finalization
- Stock一覧を`public/stock.php`へ分離し、Canonical routeを`/stock`へ整理。既存`/?tab=stock`は検索・並び替え・Page・Tag条件を維持して互換Redirect。
- 表示設定、Tab名、RSS Highlight設定を`public/settings.php`へ分離し、`/settings`へ集約。Account Settingsは従来どおりDashboard Modalを維持。
- `public/index.php`のDashboard Widget／Modal表示を内部Viewへ分割し、既存DOM／CSS／JavaScript／API契約を変えず可読性を改善。
- V1.13-A／EのPerformance計測を比較し、Stock DB helperを含め追加最適化が必要な劣化は確認されなかったため、根拠のないSQL／Cache変更は実施せず現行挙動を維持。
- V1.13-FでSecurity Header／Session／CSRF／SSRF／XSS／API境界を再確認し、Healthcheckと新規設置／Security Documentationを現行構成へ整合。
- 既存Migration `009_v1_9_mail_account.sql`と新規設置Schemaの説明を現行状態へ整合したが、DDL変更、新規Migration、必須config追加はなし。
- Application Versionを`1.13.0`へ確定。

## RSS Reader Modernization 1.12.1 — 2026-08-11

### Version 1.12.1 compatibility and regression fixes

- V1.11統合時に失われていたStock解除のAjax部分更新を復元し、対象Stockのみを削除する挙動を維持。
- Stock最終カード解除時は空状態表示、Page 2以降では前Pageへ戻る既存V1.8挙動を復元。
- StockからTaskへ追加する際、Task Widget 1件時の直接追加と複数時の既存選択Modalを復元。
- V1.12の現行実装に合わせ、履歴RegressionのV1.3-C fixtureとBrowser依存TestをCI環境へ整合。
- DB schema、Migration、configの追加変更はなし。Version 1.12のDB変更は引き続きMigration `012_v1_12_feed_keywords.sql`のみ。
- GitHub ActionsのPHP 8.1 / 8.4で全Regression PASSを確認。

## RSS Reader Modernization 1.12.0 — 2026-08-10

### Version 1.12.0 finalization

- RSS Highlightを追加し、ユーザー登録Keywordに一致するRSS Title部分を通常RSS／Search Feedの共通描画で強調表示。
- Highlight Keywordは複数登録、追加／削除、重複防止、最大50件、1件64文字までに対応。
- `feed_keyword` TableとMigration `012_v1_12_feed_keywords.sql`を追加。
- Mail Widget Phase 2として、Folder全体の未読件数、未読のみ表示、最終更新時刻を追加。
- Mail Widgetに件名／From検索、送信者Filter、IMAP Folder切替を追加。
- Mail本文取得はFolderとUIDを組み合わせて検証し、read-only境界を維持。
- Mail Folder選択は既存`dashboard_widget.widget_config`のschema 2として保存し、旧schema 1は`INBOX`として互換維持。
- Release helperをVersion 1.12.0向けへ更新し、Application Versionを`1.12.0`へ確定。
- Version 1.12でのDB構造変更はRSS Highlight用Migration 012のみ。Mail Phase 2によるTable／Column追加はなし。

## RSS Reader Modernization 1.2.0 — 2026-08-05

### Version 1.2.0 finalization

- V1.2-A～DとR2～R5の確認済み内容を統合し、Application Versionを`1.2.0`へ確定。
- 認証画面・通知・共通Error、記事表示・概要開閉・個別更新、Search Feed、記事Actionsを正式Release範囲として整理。
- 記事ActionsはStock保存、URL Copy、X投稿画面、記事TitleのみのTask追加へ対応。
- 三点リーダー、概要「＋」、新着Bellの操作性と記事Title表示領域の調整を含む。
- Version 1.2でDB Table／Column、Migration、SQL、必須設定の追加はなし。
- README、Release Notes、配置手順、Package Builder／Verifier、Version 1.2 Release Gateを更新。
- Application Runtimeの機能修正は行わず、R5からのApplication変更は`app/version.php`のみ。

## RSS Reader Modernization 1.2.0-dev.4 — V1.2-D / R5 — 2026-08-05

### New Bell title layout correction

- 記事側の新着BellをTitleの通常Flex幅から外し、Title左上へ固定。
- Bell分の余白をTitleの1行目だけに限定し、2行目は左端から表示出来るよう調整。
- Bellの22px表示、解除操作、Keyboard Focus、通常RSS／Search Feedの共通描画を維持。
- 三点リーダー、RSS概要「＋」、記事Actions、DB、SQL、設定ファイル、Version番号は変更なし。

## RSS Reader Modernization 1.2.0-dev.4 — V1.2-D / R1 — 2026-08-05

### Article Actions menu

- 通常RSSとSearch Feedの記事左端をBookmarkから三点リーダーへ変更し、1つの共通記事Actionsメニューを追加。
- 既存Stock保存処理、URLコピー、X Web Intent、記事タイトルのみのTask追加へ対応。
- Clipboard APIが利用出来ない場合は、従来Copy処理へFallback。
- X投稿用タイトルは長すぎる場合に200文字以内へ調整し、記事URLとともにURL Encode。
- Taskは現在のタブに表示される先頭のTask Widgetへ、期限なし・通常優先度で追加。記事URLは保存しない。
- 他メニューを開いた時、外側Click、Esc、Scroll、Resize、記事再描画時にActionsメニューを閉じる。
- PC／Smartphoneの44px操作領域、Keyboard操作、aria属性、カード内へ収める位置調整を追加。
- DB、Table、Column、Migration、SQL、外部Library、`.htaccess`、`config/local.php`の変更はなし。

## RSS Reader Modernization 1.2.0-dev.3 — V1.2-C / R5 — 2026-08-05

### Search Feed title color correction

- Search Feedの初期タイトル文字色を、既存カードと同じ`text-white`へ統一。
- 初回検索および個別更新後にJavaScriptで復元されるタイトルにも`text-white`を維持。
- `dark`を含む色付き見出しで、黒いタイトルが背景と同化する問題を修正。
- 背景に応じた文字色の動的切替は、全カード共通の将来課題として今回は実施しない。
- DB、API、Cache、CSS、`.htaccess`、`config/local.php`、Version番号は変更なし。

## RSS Reader Modernization 1.2.0-dev.3 — V1.2-C / R4 — 2026-08-05

### Search Feed summary and transient notice correction

- 「Stockへ保存しました」に2.5秒の自動消去を追加。
- 通常Feed専用だった概要Buttonのカード参照を、Search Feedにも対応。
- Search Feedの有効な`＋`からRSS概要を正常に開閉できるよう修正。
- 「RSS概要を確認出来ませんでした」に4秒の自動消去を追加。
- 空概要の`＋`は従来どおり表示したままdisabledを維持。
- Memoの`sessionStorage`対応は今回の対象外。
- DB、API、Cache、CSS、HTML、`.htaccess`、`config/local.php`、Version番号は変更なし。

## RSS Reader Modernization 1.2.0-dev.3 — V1.2-C / R3 — 2026-08-05

### Search Feed header layout correction

- Search Feedの見出しを通常RSSカードと同じ1段Layoutへ統一。
- `＝ / 検索語句 / 編集 / 再読み込み`を44px高の同一行へ配置。
- 長い検索語句は折り返して操作Buttonを2段目へ送らず、省略表示を維持。
- 編集・再読み込みButtonの44px操作領域とKeyboard Focus表示を維持。
- 検索処理、API、DB、Cache、記事表示、`.htaccess`、`config/local.php`、Version番号は変更なし。

## RSS Reader Modernization 1.2.0-dev.3 — V1.2-C / R2 — 2026-08-05

### Search Feed UI correction

- 初回検索成功後も見出しが「読み込み中...」のまま残る表示復元漏れを修正。
- 検索結果0件の場合も、Search Feed見出しを保存済み検索語句へ戻すよう修正。
- Structured API error時に初回見出しがLoading状態のまま残らないようError表示へ移行。
- Search Feedの見出し色を既存Widgetと同じ`success / primary / info / secondary / dark / warning / danger`表記へ統一。
- Search Feedの横幅表記を既存Widgetと同じ`1列 / 2列 / 3列 / 全幅`へ統一。
- DB、API、Cache、`.htaccess`、`config/local.php`、Version番号は変更なし。

## RSS Reader Modernization 1.2.0-dev.2 — V1.2-B / R3 — 2026-08-04

### Article title and summary control display correction

- 記事Titleを固定1行ではなく、内容に応じて1行または最大2行表示へ調整。
- 1行Titleでは不要な2行分の高さを確保せず、Stock／NEW／概要Buttonとの縦位置を自然に揃えた。
- 概要操作をUnicode `▽`からFont Awesomeの`plus-square`／`minus-square`へ変更。
- 展開中はMinus Icon、閉じた状態はPlus Iconとして表示し、44pxの操作領域は維持。
- API、DB、Cache、`.htaccess`、`config/local.php`、Version番号は変更なし。

## RSS Reader Modernization 1.2.0-dev.2 — V1.2-B / R2 — 2026-08-04

### R2 article action layout correction

- Smartphone幅で概要`▽`が薄く見え、Stockが右側へ移動していた記事行Layoutを修正。
- 記事行を`Stock｜Title｜▽`の3列へ戻し、Stockを従来位置の左側へ復帰。
- 概要`▽`は右端の独立44px列へ配置し、Icon Fontへ依存しないUnicode `▽`とColor／Font Sizeを明示。
- Loading／Empty／Error／Accordion detail rowの`colspan`を3列構成へ同期。
- DB、API、Cache、`.htaccess`、`config/local.php`、Version番号は変更なし。
- R2分割Regression: PASS 3,862／FAIL 0／SKIP 10。

### Feed article display / individual refresh

- 記事Titleの固定64文字切り詰めを廃止し、CSS Ellipsisと実寸Overflow判定へ変更。
- 実際に省略されたTitleだけ、240ms Delay後のHover／Keyboard Focusで全文Tooltipを表示。
- 各記事へ概要Toggleを追加し、`content`を優先、空の場合は`description`を使用。
- 概要は展開時だけDOMを生成し、`.text()`によるPlain Text表示、長文Scroll、元記事Linkを維持。
- 画像、iframe、動画、Script等を概要として実行・生成しない。
- Feed見出しを`＝ Title　✎ ⟳`へ整理し、編集位置を維持した個別更新Buttonを追加。
- 個別更新は既存`feed.fetch`を再利用し、owner確認、CSRF、Cache、ETag、Last-Modified、Retry、Backoffを維持。
- 更新中は現在の記事を残し、Button無効化と回転表示を行い、失敗時も旧記事を維持。
- 成功後は対象Feedだけ記事、Title、NEW件数を差し替え、他Widgetとページ全体は更新しない。
- Article行をTitle領域とAction領域へ整理し、既存Stockを維持しながら第3段／第4段で共通利用しやすい構造へ変更。
- DB、Migration、SQL、`.htaccess`、`config/local.php`、外部依存、Build環境の追加はなし。
- 分割した全RegressionでPASS 3,948／FAIL 0／SKIP 10。

## RSS Reader Modernization 1.2.0-dev.1 — V1.2-A — 2026-08-04

### Authentication / Notice / Common Error

- Login／RegistrationをBootstrap sample風Layoutから専用HTML・CSSへ更新。
- PC／Smartphone、Keyboard Focus、Native Enter submit、Password表示切替、二重送信防止へ対応。
- Login／Registrationへ中立名のHoneypotを追加し、Server側判定、汎用失敗Message、Login Throttle併用を実装。
- Logout後は旧認証Sessionを破棄し、新しい匿名SessionのFlashで「ログアウトしました。」を1回だけ表示。
- Session idle／absolute timeout時はSession IDを再生成し、Logoutとは別の期限切れMessageを1回だけ表示。
- 403／404／500／503の共通Error画面を追加し、Status、noindex／nofollow、情報非表示、Reference IDを維持。
- API Bootstrap／Configuration errorはHTMLへ変えず、Structured JSONを維持。
- Server用Root `.htaccess`のRewrite／拒否設定を維持し、ErrorDocument 403／404／500／503を追加。
- Unknown routeをDashboardの200へRewriteせず、正しい404へ変更。
- GitHub main inventoryに合わせ、添付ZIPに残っていた未参照jQuery 3.3.1とFont Awesome旧Formatを除外。
- DB、Migration、SQL、`config/local.php`追加、Feed Cache仕様変更はなし。
- 分割した全RegressionでPASS 3,744／FAIL 0／SKIP 10。

## Version 1.1.0 — 2026-08-03

### V1.1-K finalization and release

- V1.1-B～Jの機能を統合し、Application Versionを1.1.0へ確定。
- Secure Baseline、M1、M2、V1.1の回帰Testを再実行。
- V1.1追加後に古くなったM2構造TestとNode Harnessを現行実装へ同期。
- V1.1-C既存DB MigrationのDefault Prefixを`ig_`へ統一。
- 未参照のjQuery 3.3.1とFont Awesome旧形式を削除。
- Session、Feed Cache、Login Throttle Dataを配布対象から除外。
- README、Release Notes、Roadmap、設置・更新、Tag / GitHub Release手順を1.1.0へ整理。
- 完全統合ZIPとRuntime ZIPのDeterministic Build、SHA-256、CRC / Path Traversal / Manifest検証を追加。
- DBの追加変更はなく、V1.1-J / R2適用済みDBへの追加Migrationは不要。

## V1.1-J / R1 — Account Settings

- DrawerへAccount Settingsを追加。
- 現在のパスワード確認後に、Login用メールアドレスを変更可能にした。
- 現在のパスワード確認後に、新しいパスワードと確認入力でパスワードを変更可能にした。
- メールアドレスは既存仕様どおりHMAC Identityとして保存し、画面へ現在値を表示しない。
- 他UserとのIdentity重複、Active User、Transaction、MySQL Row Lock、CSRF、Throttleを維持した。
- 成功後はSession IDとCSRF Tokenを再生成し、Login状態を維持する。
- Account SettingsのTable／Column／Migration追加はない。


このChangelogはLegacy版そのもののリリース履歴ではなく、RSS Reader Modernization Projectの変更記録です。


## RSS Reader Modernization 1.1.0-dev.8 — V1.1-I / R2

- スマートフォン幅に限り、Dashboardの左右スワイプで4タブを切り替える操作を追加。
- 左スワイプは次のタブ、右スワイプは前のタブへ移動し、最初・最後のタブでは循環しない。
- Calendar、入力欄、Button、Link、Modal、Drawer、Widget並び替えHandle、画面端から始まる操作をスワイプ判定から除外。
- 縦Scrollと競合しないよう、移動距離、横方向の優位性、操作時間を制限。
- FeedとCalendarの読込中表示へFont Awesome Spinnerを追加し、成功・失敗後はbusy状態とSpinnerを解除。
- `prefers-reduced-motion`ではSpinnerの回転を止める。
- DB、Migration、API、必須設定は変更なし。

## RSS Reader Modernization 1.1.0-dev.8 — V1.1-I

- Calendar Widgetを追加し、月表示、前月・翌月・今月への移動へ対応。
- 通常予定を保存する`calendar_event`Tableと既存DB向けMigration `006_v1_1_calendar_event.sql`を追加。
- 通常予定の追加・変更・論理削除、複数日表示、最大500件・最大366日を追加。
- Task期限は`task`Tableを直接参照し、Task名、期限、優先度、完了状態の変更をCalendarへ自動反映。
- Calendar Widgetごとに完了Taskを表示するか選択可能。
- Calendar API、CSRF、owner境界、日付Validation、XSS-safe DOM構築、Migration / Browser Testを追加。
- Calendar Widget変更時のFrontend二重送信を実装中の回帰Testで検出し、1回送信へ修正。

## RSS Reader Modernization 1.1.0-dev.7 — V1.1-H

- Task項目を保存する`task`Tableと、既存DB向けMigration `005_v1_1_task.sql`を追加。
- 1つのTask Widget内に複数Taskを保持し、追加・変更・完了切替・論理削除へ対応。
- Task名、任意の期限、優先度（低／通常／高）、完了状態、作成順を保存。
- Task項目は`task`、Widgetの見出し・配置・幅・色・並び順は`dashboard_widget`へ分離して保存。
- Task CRUDをowner scope、CSRF、Transaction、Row Lock、論理削除で保護し、他Userの操作を拒否。
- Task名は1〜128文字、期限は厳密な`Y-m-d`、優先度はallowlist、1Widget最大100件へ制限。
- Calendar工程で期限を利用できるよう、owner／完了状態／期限のIndexを追加。
- 新規DB用`database/schema.sql`、CLI apply／verify、preflight／postflight、専用Regressionを追加・更新。

## RSS Reader Modernization 1.1.0-dev.6 — V1.1-G

- Memo本文を保存する`memo`Tableと、既存DB向けMigration `004_v1_1_memo.sql`を追加。
- Memo Widgetの追加・変更・論理削除、見出し、本文、見出し色、横幅1〜4へ対応。
- Memo本文は`memo`、配置・幅・色・並び順は`dashboard_widget`へ分離して保存。
- Memo CRUDをowner scope、CSRF、Transaction、論理削除で保護し、他UserのMemo操作を拒否。
- 改行を保持しながらHTMLとして解釈しない出力、1〜32文字の見出し、1〜4,000文字の本文Validationを追加。
- 新規DB用`database/schema.sql`、CLI apply／verify、preflight／postflight、専用Regressionを追加・更新。

## RSS Reader Modernization 1.1.0-dev.5 — V1.1-F

- 既存の`dashboard_widget`へClock Widgetを追加。
- Clockの追加・変更・論理削除、12／24時間、日付・秒表示、見出し色、横幅1〜4へ対応。
- Browserの現在時刻を1本のTimerで更新し、時刻表示のための継続API通信は行わない。
- ClockをFeedと同じ4タブへ配置し、V1.1-Eの並び替えに対応。
- Clock設定は`widget_config`へ制限付きJSONとして保存し、owner scope、CSRF、Transactionを維持。
- Clock専用Table、Column、Migration、必須設定の追加なし。

## RSS Reader Modernization 1.1.0-dev.4 — V1.1-E

- Feed Widgetのタイトルバーへ並び替えHandleを追加し、同一タブ内のDrag & Dropに対応。
- Mouse、Touch／Pen、Keyboardの矢印・Home・End操作を用意。
- `widget.reorder`APIでowner scope、CSRF、Transaction、重複ID拒否、古い画面との競合検出を追加。
- 並び替え失敗時は画面順を戻し、再読み込みを案内。
- 新規Feed Widgetは現在の並び順の末尾へ追加。
- DB Table／Columnの追加なし。V1.1-D postflight R2修正を取り込み。
- Follow-up R2〜R7でHandle、挿入位置表示、保存通知、見出し高さ、新着Bell表示を調整。


## RSS Reader Modernization 1.1.0-dev.3 — V1.1-D

- `dashboard_widget`を追加し、Feed、Clock、Memo、Task、Calendarの共通配置基盤を追加。
- 既存Feedを4タブ、Style、表示順を維持したFeed Widgetへ安全にBackfill。
- Feed CRUDとWidget配置を同じTransactionで同期し、owner scopeとRollbackを維持。
- `widget.list`API、Widget幅、TEXT保存の設定JSON、V1.1-E向けData Attributeを追加。
- Drag & Dropは実装せずV1.1-Eへ分離。
- Prefix、Migration再実行、M2 Dashboard render、V1.1-B/C Regressionを追加・更新。


## RSS Reader Modernization 1.1.0-dev.2 — V1.1-C

- `feed_item_state`を追加し、既存Item Identityを使った新着NEW表示を追加。
- 初回成功取得はBaseline扱いとし、2回目以降に初めて現れた記事だけをNEWにする。
- 記事単位とFeed単位の明示操作でNEWを解除し、画面表示だけでは自動解除しない。
- Cache hit、HTTP 304、stale-if-errorを含むFeed経路で同じ状態判定を使用。
- Table Prefix、owner scope、CSRF、Transaction、Migration再実行、Rollback手順を追加。


## RSS Reader Modernization 1.1.0-dev.1 — V1.1-B

- 記事URLから既知のTracking Parameterを除去。
- Feed表示前、Stock保存前、Item Identity生成前へ適用。
- 一般Query Parameterと登録済みFeed URLは維持。
- DB schema、Migration、必須設定の変更なし。
- V1.1-B専用Testと既存Regressionを追加・更新。


## RSS Reader Modernization 1.0.0 — 2026-08-02

### First stable release

- `APP_VERSION`を`1.0.0`、表示を`RSS Reader Modernization 1.0.0`へ確定。
- M4-F RC1からApplication Runtime、DB schema、公開API、Security境界、Frontend Runtime Assetを変更せず正式版へ昇格。
- deterministic builderの`final` modeで正式Release ZIPと外部SHA-256を生成。
- Final Packageを`package_status=FINAL`、`publishable=yes`としてRC / Previewと分離。
- Source全回帰、Checkpoint ZIP再展開、内部Manifest、外部SHA-256、秘密情報除外、Version整合を再確認。
- 実MySQL、実Feed、実Browser、Restore drill、GitHub hosted CIのPrivate Evidenceはこの作業環境では未収録であることをRelease Notesへ明記。
- `v1.0.0` TagとGitHub Releaseは、利用者がCommit / Push / CI確認後に作成する手順として確定。
- 新機能追加、DB Migration、必須設定追加、Cache clear、旧file削除はなし。

## RSS Reader Modernization 1.0.0-RC1 — 2026-08-02

### Release Candidate and real-environment gate

- `APP_VERSION`を`1.0.0-rc1`、表示を`RSS Reader Modernization 1.0.0-RC1`へ変更。
- deterministic builderの`rc` modeでRelease Candidate ZIPと外部SHA-256を生成。
- RCを`package_status=RELEASE_CANDIDATE`、`publishable=no`として正式版と分離。
- PHP Version、必須Extension、PDO driver、Runtime directoryを秘密情報なしで確認する環境Probeを追加。
- 実MySQL、実Feed、実Browser、GitHub hosted CI、Backup / Restore、RollbackのEvidence Templateを追加。
- Evidence形式、必須項目、Secret混入、PASS / HOLD / FAILを確認するGate Toolを追加。
- Build環境にない`pdo_mysql`、cURL、SimpleXML、mbstring、MySQL Server、完走しないChromiumはPASSへ読み替えずHOLDを維持。
- DB、公開API、Authentication / Session / CSRF / SSRF / XSS、RSS Engine、Frontend Runtime Assetは変更なし。

## Release M4-E / R1 — 2026-08-02

### Release package, manifest, notes and tag procedure

- Checkpoint ZIPと利用者向けRuntime Release ZIPを分離。
- preview / rc / finalを分けるdeterministic release package builderを追加。
- ZIP entry順、timestamp、permissionを固定し、同一Sourceから同じSHA-256になるBuildを追加。
- Package内部の`RELEASE_MANIFEST.sha256`と、ZIP全体の`.zip.sha256`を追加。
- CRC、unsafe path、Private設定、実DB系file、Secret、Version markerを確認するVerifierを追加。
- Version 1.0.0向けRelease Notes準備版と、annotated Tag / GitHub Release手順を追加。
- M4-E Previewを`publishable=no`とし、M4-F / M4-G前の誤公開を防止。
- DB、公開API、Authentication / Session / CSRF / SSRF / XSS、RSS Engine、Frontend Runtime Assetは変更なし。

## Release M4-D / R1 — 2026-08-02

### GitHub repository, portfolio and minimum CI

- GitHub ActionsへPHP 8.1 / 8.4の既存Regressionを追加。
- Workflow permissionを`contents: read`へ限定し、Secret、Deploy、Release処理を持たせない。
- SECURITY.md、CONTRIBUTING.md、Bug report templateを追加。
- Repository Description / Topics / Settings / Ruleset / hosted CIの確認手順を整理。
- Portfolio用の短文、長文、技術要点、Screenshot注意、AI支援説明例を追加。
- CIで確認する範囲と、実MySQL / Browser / Feed / Restore drillをM4-Fへ残す範囲を分離。
- DB、公開API、Authentication / Session / CSRF / SSRF / XSS、RSS Engine、Frontend Runtime Assetは変更なし。

## Release M4-C / R1 — 2026-08-02

### Installation, update, backup and recovery procedures

- 新規空DBへの設置、Legacy DB migration、Git / ZIP更新手順を整理。
- Runtime設定の読込順、Default、制約を実コードへ合わせた。
- `local.php.example` と `.env.example` を既存Runtime対応Keyへ同期。
- Database、Private設定、APP_HASH_KEY、Code VersionのBackup / Restore drillを整理。
- Code-only rollbackとDB migrationを含むrollbackを分離。
- 配置ChecklistとM4-C専用testを追加。
- DB、公開API、Authentication / Session / CSRF / SSRF / XSS、RSS Engine、Frontend Runtime Assetは変更なし。

## Release M4-B / R1 — 2026-08-02

### Documentation and third-party license alignment

- README、CHANGELOG、Documentation indexをM4-Bへ同期。
- Third-party noticeを実Assetへ合わせ、jQuery 3.7.1とFont Awesome Free 6.7.2へ更新。
- M2-Eで削除済みのFont Awesome配布PathをNoticeから除去。
- jQuery License copyをOpenJS Foundation表記へ更新。
- Font Awesome License copyを6.7.2の内容とfile名へ更新。
- Dependency / License対応表とM4-B専用testを追加。
- DB、公開API、Authentication / Session / CSRF / SSRF / XSS、RSS Engine、Frontend Runtime Assetは変更なし。

## Release M4-A / R1 — 2026-08-02

### Version 1.0.0 release baseline and inventory

- GitHub mainのM2-G commitと添付Checkpoint ZIPをM4のBaselineとして固定。
- M3成果物が存在しないことを記録し、Releaseに必要な運用・実環境確認をM4-D〜Fへ吸収。
- Version 1.0.0のQuality Gate、公開物、配布物、Release Blocker、手動確認項目を整理。
- M2-Gから変更していない重要領域をSHA-256で固定するM4-A testを追加。
- GitHub mainに存在していたLICENSE、Third-party notice、license copyをCheckpoint ZIPへ復元。
- DB、Migration、公開API、Authentication、Authorization、Session、CSRF、SSRF、XSS、RSS Engine、Frontend動作は変更なし。


## Frontend M2-G / R1 — 2026-08-02

### M2 final regression and documentation

- M2-A〜F、M1-A〜G、Secure Baselineの全testを横断実行。
- M2完了用のfinal regression testとDocumentation整合testを追加。
- 現在Version、Frontend Asset allowlist、8テーマ、依存Version、主要UI / Accessibility invariantを再確認。
- README、Roadmap、Version policy、配置ChecklistをM2完了状態へ更新。
- M2全体の実施内容、維持した契約、既知の保留事項、手動Browser確認Matrixをまとめた。
- DB、公開API、Authentication / Session / CSRF / SSRF / XSS、M1 RSS Engine、画面処理、Frontend依存Versionは変更なし。

## Frontend M2-F / R1 — 2026-08-02

### Compatible Frontend dependency refresh

- jQueryを3.3.1から3.7.1 full buildへ更新し、既存のAJAX処理を維持。
- Font Awesome Freeを5.3.1から6.7.2 LTSへ更新し、旧icon class aliasとlocal WebFontを維持。
- Font AwesomeのWebFontを現在のCSSが参照するTTF / WOFF2 8ファイルへ入替え。
- Bootstrap / Bootswatch 4.1.3、Popper 1系、Drawer 3.2.2、iScroll 5.2.0-snapshotは互換性を優先して据え置き。
- Bootstrap 5移行はdata属性、jQuery plugin、Drawer、8テーマを横断するmajor migrationとなるため、この工程へ混在させない。
- script読込順、jQuery AJAX、Bootstrap Modal / Collapse、Drawer、8テーマ、Font Awesome icon / fontを回帰testへ追加。
- DB、公開API、Authentication / CSRF / SSRF / XSS、M1 RSS Engine、M2-Dの表示と操作は変更なし。

## Frontend M2-E / R2 — 2026-08-02

### Windows PowerShell cleanup helper correction

- `tools/apply_m2e_cleanup.ps1` がWindows PowerShell 5.1で文字化けし、Parser Errorになる問題を修正。
- UTF-8 BOMなしの日本語messageを廃止し、Script本体をASCIIのみ・CRLFで保存。
- 削除対象、`-WhatIf`、Git working tree確認、`public/index.php`確認、安全境界はR1から変更なし。
- Parser Errorは削除処理開始前に発生するため、R1実行時にAssetは削除されない。
- cleanup helperの文字コード回帰testと、配置文書内のPowerShell path表記を修正。

## Frontend M2-E / R1 — 2026-08-02

### Unused Frontend asset cleanup

- PHP / HTML、Theme resolver、CSS `url()` から実際に参照されるAssetを一覧化。
- Bootstrapの非圧縮版、bundle、grid / reboot単独版、未使用Source Mapを削除。
- Font Awesomeの未使用JavaScript版、個別CSS、SCSS / LESS、metadata、SVG spriteを削除。
- Drawerの非圧縮版を削除し、実行時に使用する圧縮版を維持。
- Font AwesomeのWebFontは `all.css` の参照互換を優先し、全形式を維持。
- 使用中vendor fileのLicense header、8テーマ、Frontend library Versionを維持。
- 既存Git作業フォルダ向けに、安全確認付きPowerShell cleanup helperと完全削除一覧を追加。
- DB、公開API、Authentication / CSRF / SSRF / XSS、M1 RSS Engine、M2-Dの表示と操作は変更なし。

## Frontend M2-D / R2 — 2026-08-02

### Feed column and Drawer density correction

- fixed layout tableでStock操作列と記事列が均等幅になる回帰を修正。
- Feed tableへ `colgroup` を追加し、Stock操作列を44px、記事列を残り幅へ固定。
- Drawerの通常項目を36pxへ戻し、section見出しとpaddingをコンパクト化。
- coarse pointer環境では44pxの操作領域を維持。
- Responsive 1 / 2 / 4列、Keyboard / Focus / ARIA、Feed / Stock API、DB、M1 RSS Engineは変更なし。
- M2-D R2専用のlayout regression testとFake PDO render確認を追加。

## Frontend M2-D / R1 — 2026-08-01

### Responsive layout and UI feedback

- Feed / StockをMobile 1列、Tablet 2列、Desktop 4列のBootstrap gridへ変更。
- PHP側の4件単位row生成を外し、長いタイトル・URLを折返す表示へ変更。
- Feed cardの初期高さ、Navbarの長いタブ名、Modal、Page Top、Drawer、Touch targetを調整。
- Feed / Stockそれぞれの空画面を分け、RSS追加先をModal内へ表示。
- RSS削除を「URLを空欄」から確認付きの明示Buttonへ変更し、既存 `content.delete` APIを継続。
- Feed取得失敗Cardへ再読込Buttonを追加。
- `alert()`を画面内noticeへ置換し、Stock保存成功とMutation失敗を表示。
- Modal / Drawerの主要文言と明らかな表記揺れを整理。
- DB、公開API Response、Authentication / CSRF / SSRF / XSS、M1 RSS Engine、Frontend library Versionは変更なし。
- Responsive / UI static test、Mutation runtime test、Feed retry runtime、Feed / Stock render testを追加。

## Frontend M2-C / R2 — 2026-08-01

### Login layout correction

- semantic `main` 追加後にLogin / Register formが左寄せになる回帰を修正。
- Login用 `main.login-main` を画面幅へ広げ、既存の `.form-signin { margin: auto; }` による中央配置を復元。
- Login / RegisterのForm、認証処理、CSRF、Collapse切替、M2-CのKeyboard / Focus / ARIA対応は変更なし。
- 同じ回帰を防ぐLogin layout testを追加。

## Frontend M2-C / R1 — 2026-08-01

### Semantic HTML and accessibility

- `<!doctype html>`、`lang="ja"`、`header`、`main`、`footer`、Skip link、page headingを追加。
- Feed cardを名前付きregionとし、Loading中の `aria-busy`、状態messageのlive region、Errorのalert semanticsを追加。
- Feed編集、Stock保存、Drawer内Modal起動をkeyboard操作可能なButtonへ変更。
- RSS追加・変更ModalをForm化し、Enter submitと既存AJAX / pending guardを一つの経路へ統一。
- SettingsのNavbar URL / 表示名へLabel、icon radio groupへfieldset / legend / unique idを追加。
- Drawerの `aria-expanded` / label更新、Open時Focus、Escape Close、Tab循環、Close後Focus returnを追加。
- Modal終了後は起動元へFocusを戻し、Page Topはscrollと同時にmainへFocusを移動。
- visible focus indicatorと `prefers-reduced-motion` 対応を追加。
- Feed API、DB schema、Authentication / CSRF / SSRF / XSS、M1 RSS Engine、Frontend library Version、基本画面構成は変更なし。
- M2-C専用のsemantic / accessibility static testとNode runtime testを追加。

## Frontend M2-B / R1 — 2026-08-01

### Feed rendering and state handling

- Feed取得、状態判定、Channel title描画、Item描画を小さな関数へ分離。
- Feed cardへ `loading` / `ready` / `empty` / `error` の状態を追加。
- 初期表示にLoading、0件Feedに「記事はありません」、Timeout / 404 / upstream failureに制御済みmessageを表示。
- 不正・不足Responseや配列以外のFeed / Itemを安全側で処理。
- Channel / Item title欠損時のfallbackを追加し、記事表示は従来どおり最大5件。
- 長い記事タイトルは絵文字のUTF-16 surrogate pairを分断せず64文字相当で省略。
- Feed linkはFrontendでもhttp / httpsだけを使用し、`.text()` と `noopener noreferrer` を維持。
- 同じFeed cardのRequest pending中は重複取得を開始しない。
- `favicon.png` を明示的に参照し、HTTPS環境のfavicon 404 / Mixed Content経路を回避。
- DB schema、公開API Response、M1 RSS Engine、Frontend library Version、画面構成は変更なし。
- M2-B専用のFeed structure testとNode runtime testを追加。

## Frontend M2-A / R1 — 2026-08-01

### Frontend script foundation

- Dashboard固有のインラインJavaScriptを `public/js/dashboard.js` へ分離。
- Dashboard固有のstyle blockを `public/css/dashboard.css` へ分離。
- PHPが `fetch_content()` 呼出しを生成する方式を廃止し、Feed cardの `data-feed-content-id` から初期化。
- API Request、error処理、Event登録を一つの外部JS内へ整理。
- Event namespaceと初期化済み判定を追加し、二重Event登録を防止。
- Content / Stock / Settings / Tabsの通信中はpending状態を保持し、連続送信を防止。
- Feed描画は `.text()`、validated link、`noopener noreferrer`、最大5件を維持。
- DB schema、公開API Response、M1 RSS Engine、Frontend library Version、画面構成は変更なし。
- M2-A専用のFrontend structure testとNode runtime testを追加。

## RSS Engine M1-G / R1 — 2026-08-01

### Fetch state, Retry-After, Backoff and bounded stale-if-error

- Feed URL hash単位のprivate state JSONへ最終試行、最終成功、結果種別、HTTP status、短いerror code、失敗回数、次回試行時刻を保存。
- stateへraw Feed URL、query token、Feed本文、詳細なtransport messageを保存しない。
- transient errorへ60秒 / 300秒 / 900秒 / 最大3600秒の段階的Backoffを追加。
- HTTP 429 / 503の安全なRetry-After（delta-seconds / HTTP-date）を優先し、上限を適用。
- timeout、DNS、一時HTTP error、temporary parse errorでは、最後の正常確認から最大24時間以内のstale Cacheを利用。
- HTTP 404等のpermanent error、TLS、private address、invalid redirect、response size超過等のSecurity errorではstaleを使用しない。
- 同一URLの同時障害はURL単位Lock内で1回だけFetch・state更新し、待機processはBackoff stateを再確認。
- 新しいRepository / Factory / Queue等を追加せず、小さなhelper関数と既存FeedCache / FeedFetchServiceの拡張に留めた。
- DB、Frontend、公開API、Stock、Parser、Adapter、Item identityは変更なし。
- HTTP / state / stale boundary / concurrency / architecture / security regression testを追加。

## RSS Engine M1-F / R1 — 2026-08-01

### Conditional Feed requests and HTTP 304 reuse

- ETag / Last-Modifiedを安全に取得し、Cache schema 2へ保存。
- TTL経過後は `If-None-Match` / `If-Modified-Since` を使い、HTTP 304時は既存Feed本文を再利用。
- `body_fetched_at` と `validated_at` を分離し、304では本文取得時刻を変更しない。
- Validatorは前回のeffective URLと今回の送信先が完全一致するときだけ送信し、redirect先変更時の漏えいを防止。
- 条件なしHTTP 304を拒否し、HTTP 200では新本文をParse成功後にCache置換。
- M1-E Cache schema 1の読み込み互換を維持し、次回200取得時にschema 2へ更新。
- `APP_FEED_CONDITIONAL_REQUEST_ENABLED` を追加し、Cacheを維持したまま条件付きRequestだけ無効化可能。
- Validator専用class hierarchyは追加せず、小さなhelper関数と既存Cache/Serviceの拡張に留めた。
- stale-if-error、Retry、Fetch state、Cache-Control / Expiresは後続工程へ分離。
- HTTP / Cache / redirect / concurrency / architecture / security regression testを追加。

## RSS Engine M1-E / R1 — 2026-08-01

### Server-side Feed cache and duplicate Fetch suppression

- `FeedFetchService` を追加し、owner-scoped `FeedSource` 後の安全Fetch・Parse・Cacheを一つのorchestration boundaryへ集約。
- 正常なHTTP responseかつRSS 2.0 / RSS 1.0 / AtomとしてParse成功したFeed本文だけを `var/cache/feed/` へ保存。
- Cache key / Lock keyはconfigured Feed URLのSHA-256とし、raw URLやquery tokenをファイル名へ露出しない。
- Cache本文はversioned JSON、strict Base64、SHA-256 integrityで保持し、PHP serialize/unserializeを不使用。
- TTL初期値60秒、Cache無効化、URL単位Lock timeoutをprivate configurationとして追加。
- `flock()`によるdouble-checked lockingで、同一URLの同時Requestを1回のupstream Fetchへ抑制。
- Cache破損、書込み不能、Lock timeoutではApplicationを停止せず、SB-09 hardened transportへfail-open。
- Cache hitでもParser / Adapter / Item identityを毎回実行し、公開API、Frontend、DB、Stockのcontractを維持。
- stale-if-error、ETag / Last-Modified / HTTP 304、Fetch state / Retryは後続工程へ分離。
- Cache lifecycle / corruption / permission / symlink / concurrency / architecture / security regression testを追加。

## RSS Engine M1-D / R1 — 2026-08-01

### Deterministic Feed Item identity

- RSS 2.0 `guid`、RSS 1.0 `rdf:about`、Atom `id` を形式別Adapterから内部 `sourceItemId` へ抽出。
- `ItemIdentity` と `ItemIdentityResolver` を追加し、`source-id → link → fingerprint` の優先順位を明示。
- configured Feed URLをscopeに含む `m1i:v1:` + SHA-256形式の不透明で決定的なidentityを導入。
- `content_id` / owner IDをidentityから除外し、同一Feedの複数登録で同じItem identityを維持。
- raw source ID / URL / title / contentをidentity値、公開API、Frontendへ露出しない。
- `NormalizedItem::toArray()` と既存APIの5項目contract、DB、Stock、Frontend、Fetcher、SSRF/XSS境界を維持。
- 重複Item削除、新着判定、永続化、cache、ETag、Retryは実装せず後続工程へ分離。
- Identity priority / stability / scope / boundary / malformed input / fixture / architecture regression testを追加。

## RSS Engine M1-C / R1 — 2026-08-01

### RSS / Atom adapters and date normalization

- `FeedParser` をsecure XML loadとAdapter dispatch中心へ縮小。
- `Rss2Adapter`、`Rss1Adapter`、`AtomAdapter` と共通 `FeedAdapterInterface` を追加。
- namespace、channel/entry/item、description、`content:encoded`、Dublin Core date等の形式別処理をAdapterへ分離。
- `FeedDateNormalizer` を追加し、既存 `Y-m-d H:i:s` 出力とsource timezone非変換を維持。
- Atomは従来の `updated` を優先し、未設定時に標準 `published` をfallbackとして使用。
- `FeedLinkSelector` と `FeedXmlHelper` を追加し、Qiita/Publickey型alternate link、text link、`url` fallbackを共通化。
- `rss_parse`、`parse_start()`、`rss_normalize_date()`、`rss_select_link_candidate()` の互換境界を維持。
- DB、Frontend、FeedSource、Fetcher、API response、SSRF/XSS、cache/ETag/Retryは変更なし。
- Adapter/Date/fixture/architecture/security regression testを追加。

## RSS Engine M1-B / R1 — 2026-08-01

### Feed Source model

- `FeedSource` を追加し、既存 `content_id` / `content_owner` / 検証済みURLをimmutableなFeed Engine modelとして表現。
- `FeedSourceMapper` を追加し、owner-scoped active content rowを認証済みownerと再照合してmodel化。
- Mapperはraw `content_value` を使用せず、`app_validate_feed_url()` 後のURLだけを受け取る構造に変更。
- `FeedFetcher` は任意URL文字列ではなく `FeedSource` のみを受け取るinterfaceへ変更。
- 不正・欠損DB rowはoutbound fetch前にfail-closedし、generic 500 responseとserver logへ分離。
- DB schema、Frontend、API response shape、SSRF/XSS boundary、cache/ETag/Retryは変更なし。
- M1-B専用のmodel/mapper/transport/API failure/static architecture testを追加。

## RSS Engine M1-A / R1 — 2026-08-01

### Fetcher / Parser responsibility split + Normalized Item

- `FeedFetcher` を追加し、`feed.fetch` のHTTP取得をSB-09 `app_safe_http_fetch()` 経由の明示的境界へ分離。
- `FeedParser` を `app/feed/` へ分離し、RSS 2.0 / RSS 1.0 / Atomの既存解析behaviorを維持。
- `NormalizedItem` を導入し、Parser内部では共通Item modelを生成。
- `parse_start()` と `rss_parse` compatibility aliasを残し、既存API array contractを維持。
- APIのowner lookup → stored URL validation → hardened fetch → parse → XSS-safe payloadの順序を維持。
- M1-A専用の実行test / architecture static testを追加。
- DB schema、Frontend、cache、ETag、retryは変更なし。

## Secure Baseline SB-15 / R3 — 2026-07-30

- PHP fallbackとDB schemaのUI defaultを統一。
- schemaのNavbar URL defaultを明示的HTTPSへ統一。
- Legacy hash evidenceからBuild環境固有の `/mnt/data/` pathを除去。
- `APP_HASH_KEY` の継続保持・安全なbackupに関する運用注意を追加。
- Version / tests / package manifest / Initial Commit資料をR3へ同期。

## Secure Baseline SB-15 / R2 — 2026-07-30

### Git pre-commit cleanup

- 未使用のLegacy暗号化関数削除後の状態を正式Checkpoint化。
- 削除済みTweet UIに対するdead JavaScript、空のlist item、古いコメントを削除。
- 未使用Vue 2.5.17 asset/runtime依存の削除済み状態へREADME/Roadmap等を同期。
- Visible version markerをSB-15 R2へ更新。
- Package manifestを最終内容から再生成。
- ProductのRSS/Auth/API/DB behavior変更なし。

## Secure Baseline SB-15 / R1 — 2026-07-30

### Documentation / Initial Commit gate

- READMEをSecure Baseline完成時点へ更新。
- Legacy解析、Modernization、Security、Change map、Roadmap、Initial Commit gateを文書化。
- Production deployment / new DB / table prefix手順を整理。
- Secure Baselineで意図的に残した制約を明示。
- GitHub Initial Commit対象からsecret/data/log/session等を除外する条件を再確認。
- Runtime機能変更なし。Visible version markerのみSB-15へ更新。

## Secure Baseline SB-14 / R1 — 2026-07-30

### Final regression/security matrix

- Authentication transaction rollback試験を追加。
- SSRF special-use address matrixを拡張。
- XSS、Parser fixture、CSRF surface、4-tab、repository leak scanを横断確認。
- 拡張試験で検出した特殊用途IPv4/IPv6判定の不足を明示CIDR拒否で補強。
- ZIP再展開後の全回帰試験・secret scan・manifest照合をRelease Gate化。

## Secure Baseline SB-13 / R2 — 2026-07-30

### Schema / data integrity / table prefix

- MySQL 8向けsanitized schemaを整備。
- `utf8mb4_unicode_ci`、relationship IDのUNSIGNED化、query pattern用Index、`user_conf.user_id` UNIQUEを定義。
- `DB_TABLE_PREFIX` を導入し、Runtimeの固定 `ig_*` 依存を除去。
- `schema.sql` / audit / migration / fixtureをprefix対応。
- 新しい空DBから開始する経路を追加。
- Existing Legacy DB向けpreflight / migration / postflightを用意。
- Legacy duplicate/orphanを自動削除・統合しない方針を維持。

## Secure Baseline SB-12 / R2 — 2026-07-30

### Atom link hotfix

- Atomの `<link href="...">`、`rel="alternate"`、複数linkを安全に選択する処理を修正。
- Qiita型 / Publickey型のAtom fixtureを追加。

## Secure Baseline SB-11〜12 / R1 — 2026-07-30

### Legacy bug fixes / PHP 8 stabilization

- 4タブlocationを0/1/2/3へ統一。
- Feed 0件・5件未満・4の倍数以外の表示不具合を修正。
- Feed type判定、設定値保持、二重submit、HTML構造等のLegacy不具合を整理。
- PHP 8.1+をRuntime最低要件として明示。
- Warning/Notice/Deprecated/TypeErrorにつながる境界を整理。
- RSS 2.0 / RSS 1.0 / Atom parserの失敗扱いを改善。

## Secure Baseline SB-08〜10 / R1 — 2026-07-30

### Validation / SSRF / XSS

- ID、enum、length、URLのstrict validationを追加。
- Feed fetchをserver-side registered URLから実行。
- HTTP/HTTPS限定、DNS/IP検証、redirect再検証、TLS verification、timeout、body上限を導入。
- Stock保存時の記事ページ再Fetchを廃止。
- Feed/DB/UI出力をescapeし、Feed payloadをplain text + validated URLへ正規化。

## Secure Baseline SB-05〜07 / R1 — 2026-07-30

### API / authorization / CSRF

- `public/api_v1.php` をthin HTTP boundaryへ縮小し、`app/api.php` にdispatcherを分離。
- POST-only explicit action APIへ整理。
- ownerはrequest値ではなく認証済みSessionから決定。
- Content/settings/tabs/stock/feed fetchへownership enforcementを追加。
- Login / Register / API / LogoutへCSRFを適用。

## Secure Baseline SB-03〜04 / R2 — 2026-07-29

### Session / authentication

- Session処理を中央化し、private `var/session/` へ保存。
- strict mode、cookie-only、HttpOnly、SameSite=Lax、HTTPS時Secureを設定。
- Login時Session IDを再生成。
- idle / absolute timeoutを導入。
- `password_hash()` / `password_verify()` へ移行。
- normalized email identity + HMACを採用。
- Duplicate identityをfail closed。
- Registration switchとLogin throttleを追加。
- Legacy credential自動移行は行わない方針へ確定。

## Secure Baseline SB-00〜02 — 2026-07-29

### Legacy freeze / boundary / PDO foundation

- Legacy sourceのhash / treeを凍結記録。
- `public/` を唯一のWeb公開領域へ分離。
- secrets / DB dump / logs / sessionを公開対象から分離。
- PDO exception mode、native prepare、assoc fetch、MySQL `utf8mb4`を設定。
- SQL parameter bindingを導入。
- user + user_conf作成をtransaction化。
- 日時formatを `Y-m-d H:i:s` へ修正。


## V1.2-C
Search Feed（登録RSS横断検索、共通RSS、AND/OR、カード個別更新）を追加。DB Schema変更なし.
