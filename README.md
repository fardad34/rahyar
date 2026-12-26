# Rahyar

A truck and passenger vehicle navigation web application. The original static application, facility/geographic data, radio/media player, weather, border calculations and route options are preserved. This branch adds a Supabase-backed reporting/account layer and development tooling without a framework rewrite.

**This is a review branch, not a production release.** The map-first navigation redesign is documented in [NAVIGATION_REDESIGN.md](docs/NAVIGATION_REDESIGN.md). See [staging access and iPad setup](docs/STAGING_ACCESS.md). See [progress](docs/IMPLEMENTATION_CHECKLIST.md), [handover](docs/RELEASE_HANDOVER.md), [architecture/context](PROJECT_CONTEXT.md), [recovery](docs/RECOVERY.md) and [external services](docs/EXTERNAL_SERVICES.md).

## Local development / Codex Projects

Install Node.js 24 LTS, npm and Git. Clone into your own Projects folder, then open that folder as an existing project in Codex:

```sh
git clone https://github.com/fardad34/rahyar.git
cd rahyar
git switch feature/reliability-data-20261124
npm ci
```

Copy `.env.example` to `.env.local` and obtain the URL and **publishable** key for the existing Supabase project `pdipokhucdzttziyzoiw`. Never use a service-role/secret key. These two values configure the browser Data API under RLS; they do not grant administration. Without them, navigation works and shared services report their configuration failure.

```sh
npm run dev
```

Open **http://localhost:3000**. The development server binds only to loopback, serves `dist/` and the five local API handlers, and does not expose `.git` or environment files. `predev` builds the new client and copies the same Leaflet 1.9.4 version locally. There is no hot reload; refresh after edits. `PORT=3001 npm run dev` changes the port on macOS/Linux; use `$env:PORT=3001; npm run dev` in PowerShell. Storage is per host/port/browser.

The existing Vercel project is `rahyar`, ID `prj_VWcZXiqXvf9CJLRqCsgr73fRqAlV`, team `team_PuUJOIzmcLUiNoqlGAdgDzLR`. Development and preview configuration are set there; production credentials are intentionally not configured. No duplicate project is required. `.vercel/` and `.env.local` are ignored.

## Commands and tests

| Command | Purpose |
| --- | --- |
| `npm run dev` / `npm start` | Build and serve locally |
| `npm run build` | Bundle only the new reporting client; copy Leaflet; create offline manifest |
| `npm test` | Run all unit/regression test files, including the original 14 files |
| `npm run check` | JavaScript syntax and JSON/manifest parsing |
| `npm run test:ui` | Opt-in map-first navigation, bottom-sheet and mobile browser regression checks |
| `npm run verify` | Checks followed by all unit/regression tests |
| `npm run test:integration` | Opt-in real Supabase authorization/report checks |
| `npm run test:browser` | Opt-in two-browser realtime/offline queue checks |
| `node tests/integration/weigh-status.browser.cjs` | Opt-in real two-account Wasi Open/Closed WebSocket checks |
| `node tests/integration/planning.browser.cjs` | Responsive/planning/offline reload browser checks |

The original invocation remains supported from the repository root:

```sh
node --test tests/*.test.cjs
```

The original baseline reported 25 results. This branch reports **79**, adding report confidence/direction/expiry, queue ownership, voice availability, data-assistant, staging adapter and Wasi identity/search tests. Two existing assertions were updated for intentionally brighter satellite rendering and explicit fork direction wording. No original test file or fixture was removed.

Live tests require two dedicated test accounts and a credentials JSON file **outside the repository**, passed via `RAHYAR_TEST_USERS_FILE`. Do not use real driver accounts or commit credentials. Browser tests use system Chromium by default (`CHROMIUM_PATH` can override) and synthetic GPS/recorded fixtures. They do not prove physical Safari or actual speech audibility. Set `BASE_URL` for the browser's application URL. Network-restricted Node environments may require their platform's proxy configuration (this workspace uses `NODE_USE_ENV_PROXY=1`).

Run `npm run verify` after modifications and repeat the affected live/browser tests. Unit tests do not call external providers. Live tests create real reports in the selected database: use authorized synthetic accounts in the existing project, hide their shared reports afterward, and remove/revoke only those accounts when authorized. Do not create another cloud project.

## Architecture

```text
api/                         Serverless config, health and data-assistant handlers
src/cloud-client.js          Account/session, report subscription and offline queue
src/report-model.cjs         Direction/expiry/confidence/filter logic
src/assistant-data.cjs        Deterministic lookup; no LLM
supabase/migrations/          Applied, additive schema migrations
supabase/verify.sql           RLS/privilege/publication/registry assertions
scripts/                     Build, local server, checks and tests
DIST BELOW REMAINS THE ORIGINAL CLASSIC-SCRIPT APPLICATION:
dist/index.html              Markup and explicit script load order
dist/app.js                  GPS, routing, ETA, weather, route lifecycle
dist/truck-routing.js        Valhalla truck/auto profiles and border-aware alternatives
dist/road-context.js          Regions, facilities, units and boundaries
dist/focus-dashboard.js       Watched cities, trip dashboard and fullscreen fallback
dist/road-media.js            Original radio/local media IndexedDB implementation
dist/station-alerts.js        Route-relative station alerts, shared status presentation
dist/shared-reports.js        Bridge from navigation/map state to cloud reports
dist/development-enhancements.js Vehicle cards, history/favorites, explicit settings sync
dist/trip-storage.js          Last route package and basic offline canvas/guidance
dist/sw.js                   Opt-in app cache; no API/auth/tile caching
dist/vendor/                 Original licensed vendors + generated pinned bundles
dist/*.json                  All original geographic and facility datasets
tests/                       Original fixtures and regression tests + additions
```

Application scripts share globals and retain their load order. New modules bridge into them rather than replacing the routing/media/weather implementation. Generated assets (`vendor/rahyar-cloud.js`, `vendor/leaflet/`, `offline-manifest.json`) are ignored and reproducibly generated by the build; original `dist/` assets/datasets remain tracked.

## Shared reports and privacy

Sign in with email/password to submit or view shared reports. Navigation does not require an account. Report categories are exactly Police, Road Closed, Construction, and Weigh Station (Open/Closed). GPS/time/direction are attached where available. Offline reports are queued under their submitting account and expire before replay if stale; another account cannot submit that queue.

Station observations must match a registered government station and be submitted within 1.5 km with a fresh accurate GPS fix and heading. A single observation is shown as unverified; two independent matching drivers may produce a corroborated driver status. Conflicting/stale/missing-direction evidence remains **Unknown**. Corroboration is not an official government status. All original 212 government station records are included; commercial scales are excluded.

Profiles and saved records use owner RLS. Account settings sync is explicit and private; vehicle/media/history state also remains on this device unless deliberately synchronized. Media files are not uploaded. Shared location reports are visible to other signed-in drivers and expire. API calls and user tokens are never service-worker cached. Notice acceptance has a new version in all six languages.

## Limits and release restrictions

- Direct long requests still exceed the public Valhalla limit. Bounded vehicle-aware segmentation now produced continuous Canada-only Toronto–Winnipeg and Toronto–Vancouver truck routes in live checks. Each section/join uses the vehicle router; no car geometry is substituted. Global optimality and every corridor alternative have not been verified.
- Ontario 511 confirms the existing Wasi South record (often searched as Wassi). Search now accepts either spelling and dashboard station identities match the central registry. The official inventory supplies no Open/Closed field; unverified operating status remains Unknown.
- Ask Rahyar provides local trip answers and asks for confirmation before applying route or map changes. Voice input and reading replies depend on the browser and installed voices. The optional private AI beta uses a server-only `OPENAI_API_KEY` and `RAHYAR_ASSISTANT_MODEL` (default `gpt-4.1-mini`). Apply the assistant quota migration before enabling the key. Each eligible account can make 30 model requests per UTC day. If the key is absent, the quota is exhausted, or the provider is unavailable, the app stays in trip-data mode. Requests to the provider contain the question, recent chat turns and selected route facts.
- Offline preparation includes route geometry, instructions, truck profile and app assets. No offline basemap, satellite tiles or rerouting. Safari can evict data; Wi-Fi detection/persistent storage are not guaranteed.
- Six-language notices/voice options/core controls are present; full interface translation and physical voice verification remain incomplete.
- No verified truck-legal blue road layer or new live official-alert feed is claimed. Existing official reference links remain.
- Production/main and the existing public website remain unchanged. Auto Git deployments are disabled in `vercel.json`. Vercel Hobby's [terms](https://vercel.com/legal/terms) restrict it to personal/non-commercial use; a commercial staging release needs eligibility clarification or a separately approved hosting arrangement. No upgrade is authorized.

No application redistribution license was supplied. Preserve the existing vendor/data attribution; Leaflet Rotate includes GPL-3.0 terms. Review licensing separately before commercial redistribution.

Latest road-test corrections and current limitations: [18 November feedback update](docs/ROADTEST_FEEDBACK_20261118.md). On the existing preview, use **More controls → Update app** (translated according to Settings → Interface language) to refresh while preserving local trip/settings and an existing valid session. Hosting login protection is independent.

Latest Safari/UI follow-up, verification and remaining data limitations: [Safari follow-up](docs/SAFARI_UI_FOLLOWUP_20261118.md).

Trip reporting, admin invitation, protected sharing, verification and remaining limits: [21 November update](docs/TRIP_REPORTS_20261121.md). Reports are under Settings or the main menu → Trip reports & sharing.

Current request-by-request status, including incomplete requirements: [completion review](docs/REQUEST_COMPLETION_REVIEW_20261121.md). Long-route and waypoint alternatives retain genuine provider options; three are never invented when unavailable.

Immediate route-choice memory, default revalidation and exact Calgary-corridor limitations: [corridor preference follow-up](docs/CORRIDOR_PREFERENCES_20261122.md).

Nearby bypass alternatives, PTH 101 North reference evidence, approximate tail ETA provenance and remaining limits: [upcoming-corridor follow-up](docs/UPCOMING_CORRIDORS_20261122.md).

## Persian basic audio and road label release

See [the review, limitations and verification](docs/AUDIO_LAYOUT_RELEASE_20261123.md). Persian basic uses nine bundled synthetic MP3 prompts (about 196 KiB), decoded through Web Audio without a browser Persian voice or external TTS. It does not read arbitrary road names, exit numbers or numerical speed limits. The native-device voice option remains available when exposed.

Optional regeneration requires Python 3, eSpeak NG (Persian voice data) and ffmpeg: `python3 scripts/generate-persian-prompts.py`. These are not runtime dependencies and are not required for normal builds. Only generated audio and the phrase manifest ship with the app. Browser checks: `BASE_URL=http://127.0.0.1:3000 node tests/integration/speech-media.browser.cjs` and `BASE_URL=http://127.0.0.1:3000 node tests/integration/road-slot.browser.cjs`.

## Three-stage development release (24 November 2026)

See [Stage 1](docs/stages/STAGE1.md), [Stage 2](docs/stages/STAGE2.md) and [Stage 3](docs/stages/STAGE3.md). Each has a stacked development branch/PR and a separate Netlify Deploy Preview. Main/production publishing remains locked.

The service worker automatically prepares the shell on HTTPS/loopback. Only a successfully installed version activates. Shell/home are network-first with a 4-second cached fallback; JSON/CDN use stale-while-revalidate; a maximum of 600 visited tiles are retained, not a downloadable region. Live providers and private APIs are never intercepted. Cached maps may be incomplete/stale and browser storage may be evicted. No offline rerouting or newly verified truck legality is claimed. Explicit Basic preparation/delete controls remain.

When changing a script, update its `?v=` in `dist/index.html`; bump `REV` in `dist/sw.js` for a new shell generation, run tests/build, and verify an actual offline reload. Keep no-cache headers for HTML/worker. Local DM Sans/Manrope fonts and Leaflet have source/license notices under `dist/vendor/`; no unpkg/Google Fonts runtime dependency remains.

Settings → Routing provider accepts an explicit HTTPS Valhalla route endpoint (HTTP only on loopback for development). Custom routes go directly from browser to that endpoint with your actual vehicle profile; configure CORS on your server. No embedded credentials/query keys are accepted; no silent fallback to public Valhalla occurs. The public service can reject routes, rate-limit or be unavailable; it cannot certify all truck restrictions. Do not lower actual truck dimensions to make a rejected route appear valid.

**Future proposal, not implemented:** gradually move classic frontend scripts to `src/` behind a tested build/module boundary, starting with routing/data adapters. The new reporting client already has a build; the shared-global frontend remains intact. A wholesale migration requires a separate review/approval.

License decision: the existing `leaflet-rotate` plugin is GPL-3.0. Public distribution may carry license obligations; the owner must decide whether to retain it or approve a separately reviewed replacement. No license conclusion or legal advice is implied, and this release preserves the existing plugin.
