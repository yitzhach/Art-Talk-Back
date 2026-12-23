# Decisions

Every default taken during the build, with date and reason. Newest at the
bottom. **Status:** `locked` (from the spec), `default` (taken without asking,
change any time), `needs Isaac` (blocks the phase named).

The spec's own locked decisions and open-question defaults are in
[docs/SPEC.md → Decisions](docs/SPEC.md#decisions) and are not repeated here.

---

### D-001 · This repo is the monorepo · 2026-10-01 · default
The spec names the repo `studio-platform/`. Using the existing blank
`Art-Talk-Back` repo instead; the name can be changed on GitHub later without
touching code.

### D-002 · Live show tracker is `art-show-tracker` · 2026-10-01 · default
`show-tracker` is the default "Hello world" script, never changed.
`art-show-tracker` is a real static app, deployed three times after it.
Evidence: [docs/cloudflare-inventory.md](docs/cloudflare-inventory.md).

### D-003 · Live invoice tool is `iaa-invoice` (+ `iaa-invoice-api`) · 2026-10-01 · default
`iaa-invoice` was built the same day as the API and matches its share-link
paths; `invoice` is the earlier localStorage-only version. Both stay
deployed (D-015).

### D-004 · Identity tables are global, not per studio · 2026-10-01 · default
The spec says `studio_id` on every row. Exceptions: `studios` (it *is* the
studio), `users` and `login_codes` (one person can belong to several
studios, and sign-in happens before a studio is chosen). `memberships` carries
`studio_id` and is what grants access; `sessions` carries the *active*
`studio_id`, which is where the API reads it from. Every studio-owned record
carries `studio_id` as specified.

### D-005 · Sessions store a hash of the token · 2026-10-01 · default
Legacy stored the raw session id. `sessions.token_hash` is sha256 of the
cookie value, so a database leak doesn't leak live sessions. Cookie renamed
`iaa_s` → `studio_session`.

### D-006 · Percentages in basis points · 2026-10-01 · default
`deposit_bps` (5000 = 50 %) and `tax_rate_bps` (825 = 8.25 %), integers, for
the same reason money is integer cents: no float rounding on invoices.

### D-007 · Undo token is the activity_log id · 2026-10-01 · default
`POST /v1/activity/{id}/undo` writes a *new* change restoring `before`, logged
with `undo_of = id`, and sets `undone_at` on the original. Returns 409 if the
record has changed since, so a later edit is never overwritten silently.
`activity_log.seq` (integer) is the sync cursor and is never used as an id.

### D-008 · A file links to one record · 2026-10-01 · default
`files.entity_type` + `entity_id` instead of legacy's separate
`client_id` / `project_id` / `invoice_id` columns. Add a join table only if a
real case needs one file on two records.

### D-009 · Legacy tables arrive with their phase · 2026-10-01 · default
`projects`, `invoices`, `messages`, `shares`, `notifications` from
`iaa-invoice-api` are not in migration 0001. They land in Phase 4 per the
spec's data model, redesigned with the same conventions.

### D-010 · Sign-in code request always returns 204 · 2026-10-01 · default
Legacy returned the code in the response when Resend wasn't configured. New
API: always 204 (so emails can't be probed); in `dev` only, the code is
written to the Worker log.

### D-011 · Artwork statuses · 2026-10-01 · default
`available`, `reserved`, `sold`, `not_for_sale`, `archived`. On loan /
consigned goes in `meta` until a gate needs it as a status.

### D-012 · Migration SQL is hand-written first, Drizzle matches it · 2026-10-01 · default
`0001_foundation.sql` was written by hand for Phase 0 review. In Phase 1 the
Drizzle schema in `packages/core` is written to match it, and drizzle-kit
output is diffed against it before anything is applied. From 0002 on,
drizzle-kit generates migrations as the spec says.

### D-013 · OpenAPI draft is hand-written, then replaced · 2026-10-01 · default
`workers/studio-api/openapi.draft.yaml` is the review copy of the contract. In
Phase 1 the spec is generated from Zod via `@hono/zod-openapi`; the draft is
deleted once generated output matches it. JSON field names are camelCase;
columns are snake_case.

### D-014 · Clients may supply record ids · 2026-10-01 · default
Create endpoints accept an optional ULID `id`, so a record made offline keeps
the same id after sync. The server rejects ids that already exist in another
studio.

### D-015 · Unused Workers are ignored, never deleted · 2026-10-01 · locked (Isaac)
Overrides the spec's Phase 1 step "List scratch Workers; delete once Isaac
confirms" and the Starting-point action "delete the rest". Workers the
platform doesn't use stay deployed and untouched. The platform only builds on
the Workers listed under *In the platform* in
[docs/cloudflare-inventory.md](docs/cloudflare-inventory.md). Apps moving onto
the platform keep their existing Worker name, because the localStorage import
only works from the same address. Brand-new Workers are named `studio-*` so
they can't overwrite an existing tool.

### D-016 · Other-studio ids return 404 · 2026-10-01 · locked (Isaac)
A record id from another studio is answered exactly like a missing one, so
existence never leaks across studios.

### D-017 · Idempotency-Key repeats rebuild from activity_log · 2026-10-01 · locked (Isaac)
The key is stored as `op_id`; a repeat returns the result rebuilt from the
logged `after`. No response table.

### D-018 · R2 keys are `studios/<studio_id>/<file_id>-<name>` · 2026-10-01 · locked (Isaac)
Flat per studio; moving a file between records never moves the object.
Per-studio export and delete is one prefix.

### D-019 · Rate limits deferred to Phase 6 · 2026-10-01 · locked (Isaac)
Only the sign-in code limit (6 tries per code) ships in Phase 1.

### D-020 · File links are signed by studio-api, not S3 presigned URLs · 2026-10-01 · default
`upload-url` / `download-url` return short-lived (15 min) links to
`/v1/files/{id}/content`, HMAC-signed with the `SIGNING_KEY` secret over method,
file id and expiry; studio-api streams the bytes to and from R2 through its
binding. Same flow for apps as presigned URLs, works fully in local dev and
tests, and removes the need for an R2 API token (Needs-OK #8). Limit: uploads
go through the Worker, so they're capped by its request size (100 MB, matching
the API's own cap).

### D-021 · Emails are stored lowercase; no COLLATE NOCASE · 2026-10-01 · default
Drizzle can't express column collations, so a Drizzle-generated migration
(0002+) could silently drop them. The API lowercases every email instead.
Migration 0001 was changed before it was applied anywhere.

### D-022 · First studio is created on the owner's first sign-in · 2026-10-01 · default
An email listed in `OWNER_EMAILS` with no membership gets a studio (named
`STUDIO_NAME`), an owner membership and default settings, in one batch logged
as `studio.create`. Sign-in bookkeeping (login codes, sessions, users) isn't
studio data and isn't written to activity_log.

### D-023 · Role permissions for Phase 1 · 2026-10-01 · default
Owner: everything. Staff: read and write artworks, clients and files, read
settings and activity, undo; no deletes, no settings changes. Client role: no
studio routes until the client portal (Phase 4). Missing permission → 403
(other-studio records are still 404, D-016).

### D-024 · activity_log stores the API shape · 2026-10-01 · default
`before` / `after` are the record exactly as the API returns it (camelCase),
so undo, sync and idempotent repeats replay it without translation.

### D-025 · compatibility_date 2026-08-15 · 2026-10-01 · default
The newest date the bundled local Workers runtime supports. Bump it with
Wrangler upgrades.

### D-013 (amended) · 2026-10-01
Phase 1 routes now come from the code (`docs/openapi.json`, `pnpm openapi`,
checked in CI). The draft keeps only the Phase 2 routes, as
`workers/studio-api/openapi.phase2.draft.yaml`, and is deleted once those are built.

### D-026 · Migrations stay hand-written SQL · 2026-10-01 · default
Amends D-012. The drift test compares columns, indexes and foreign keys, but
not CHECK constraints, and drizzle-kit doesn't know the SQL-only CHECKs. A
drizzle-kit-generated migration that rebuilds a table could drop them. So every
migration is hand-written SQL, Drizzle mirrors it, and the drift test guards the
mirror. drizzle-kit is used only inside that test.

### D-027 · One undo for a multi-record action · 2026-10-01 · default
When an action writes more than one record (e.g. `artwork.mark_sold` changes
the artwork and the show), its log entries share a `job_id`. Undoing any of
them undoes all of them, newest first, each version-checked; it's all or
nothing. This is the spec's "undo a whole job", ahead of Phase 4's Workflows.

### D-028 · Sync merge rules · 2026-10-01 · default
For an update whose `baseVersion` is behind the server: fields the server
changed since `baseVersion` (read from activity_log) keep the server's value
and come back as conflicts; money fields (`*Cents`), `status`, `outcome` and
`currency` from the device never auto-merge either; every other field merges.
A delete from a device that's behind is a conflict. Creates and named actions
run as-is. A conflict is reported once and then dropped from the device's
outbox: the "review change" card is how the artist re-applies it.

### D-029 · A sale's price lives on the artwork until Phase 4 · 2026-10-01 · default
`artwork.mark_sold` sets `status: sold` and records `meta.sale` (price, currency,
client, show, time); at a show it also updates `show_artworks`. Phase 4's
`transactions` table takes over the money side and imports these.

### D-030 · Production database is a new `studio-db-prod` · 2026-10-01 · locked (Isaac)
Created in eastern North America. The empty legacy `iaa-db` stays untouched.
Production files use the existing `iaa-files` bucket.

### D-031 · Staging deploys by a manual GitHub workflow · 2026-10-02 · default
`.github/workflows/deploy-staging.yml` (workflow_dispatch only) runs typecheck + tests, applies D1 migrations to `studio-db-staging`, deploys `studio-api-staging`, then sets secrets. Owner email and sending address are GitHub *variables* (`OWNER_EMAILS`, `MAIL_FROM`), passed with `--var` so they aren't committed; `RESEND_API_KEY` is a secret. `SIGNING_KEY` is generated once and never overwritten (rotating it breaks existing file links). Secrets are set after the first deploy, because `wrangler deploy` is what creates the Worker. Production is not deployed from CI yet.

### D-032 · Show Tracker moves onto the platform as a narrow slice · 2026-10-02 · Isaac
`yitzhach/art-show-tracker` is ~11k lines of classic-script JS with its own honesty rules and a schema-v11 localStorage blob. Phase 2 syncs only the show ledger and sales through the SDK. Applications, expenses, events, contacts, debriefs, rankers, reviews, catalogue hearts and intel stay in localStorage; contacts never sync. The app is copied to `apps/show-tracker/` and made a PWA first; its screens and `AST` interface stay. Moving the rest is later-phase work.


### D-033 · Show Tracker lives in `apps/show-tracker/` as a copy · 2026-10-02 · default
`tracker/` from `yitzhach/art-show-tracker@d32e9f1` is copied unchanged, with its `build/` (suites and data tools), `CLAUDE.md` and `docs/`, so its own suites run against the copy (`node build/run-suites.cjs`). Not copied: its `worker/` (members intel, undeployed) and the unrelated React portfolio at that repo's root. The tracker keeps its rules: classic scripts, no build step, opens from `file://`. The source repo is untouched; it stays what the live `art-show-tracker` Worker builds from until Isaac OKs the swap (phase-2 OK #5).

### D-034 · The tracker's PWA shell is network-first · 2026-10-02 · default
`tracker/manifest.webmanifest`, icons and `sw.js`, registered by `pwa.js` on every page except `embed.html`. The worker caches every file the pages use on install (a suite fails if a file in `tracker/` is missing from its list) and answers **network first**, falling back to the cache when offline or after 5 s: the tracker's history is "the site looks stale = a cached script", so a fresh copy always wins online. It never answers non-GETs, other origins, or `/v1/` (the studio API). Cache entries drop the `?v=` token, one copy per file. On `file://` nothing registers and the app behaves exactly as before.

### D-035 · Tracker sales get a `sales` table, not `artwork.mark_sold` · 2026-10-02 · default
A Show Tracker sale names a piece in words ("Heron, small", qty 3 prints), may be unpriced (null, never $0), carries its own date (null = not known) and is edited and deleted like any row. `artwork.mark_sold` needs a catalogued artwork and a price and stamps today's date, so it can't hold these honestly. Migration 0003 adds `sales` (show_id and artwork_id both optional, price_cents nullable, quantity, sold_on, payment_method, size and medium as written, source + external_id for card-reader imports) with `sale.create/update/delete`, `/v1/sales`, and `sales:*` permissions. A sale may name a soft-deleted show of the same studio (the sale happened; its history outlives the show's row) (staff: read/write, no delete). `priceCents` is a money field, so it never auto-merges (D-028). `artwork.mark_sold` stays the path for catalogued artworks (D-029); Phase 4's `transactions` imports both. Gate 1 for the tracker reads "logs a sale at a show": sale, show and activity log agree on the second device.

### D-036 · In sync, `meta` merges per key · 2026-10-02 · default
A sync update's `patch.meta` holds only the keys the device changed and is laid over the stored meta (a key can be set to null, not removed). When the device is behind, each key follows D-028 on its own: a key the server changed since `baseVersion`, or any `*Cents` key, comes back as a conflict on `meta.<key>`; other keys merge. Without this, two devices editing different tracker-only fields (kept in meta, D-038) would always conflict. REST `PATCH` is unchanged: its `meta` still replaces the whole object.

### D-037 · The SDK reaches classic-script pages as a checked-in bundle · 2026-10-02 · default
The tracker has no build step and must keep none (its own rules), but `@studio/sdk` is TypeScript with imports. `apps/show-tracker/build/bundle-sdk.mjs` (esbuild) builds `packages/sdk/src/browser.ts` into one IIFE, `tracker/studio-sdk.js`, publishing `window.StudioSDK`; it is checked in like a vendored library (33 KB; idb + ulidx, no zod/drizzle: the SDK imports ids from `@studio/core/ids`). CI runs `bundle:check`, which fails if the file isn't what the source builds to.

### D-038 · How the tracker's shows and sales map onto the platform · 2026-10-02 · default
`tracker/studio-store.js` plugs in under `AST.Store` (same async surface as LocalStore) for **shows and sales only**; every other collection falls through to LocalStore by the Store's existing rule, and contacts are pinned there by core.js whatever the backend. Mapping: columns where the platform has them (`name`, `city`, `startsOn`/`endsOn`, booth fee → `feeCents`, `status`, `notes`; sale `title`/`priceCents`/`soldOn`/…), everything else in `meta` (state, lat/lng, apply-by, rating, jury fee and gross sales in cents, route number, alternate, hidden, url, source, catalogue id). Statuses: interested→planned, waitlist→applied, not_applying→cancelled, the rest by name; the tracker's own word rides in `meta.trackerStatus` and wins only while it still agrees with the platform status. Null stays null both ways; money is whole cents. A value a column can't hold (too long, not a YYYY-MM-DD date, a negative amount) is kept whole in meta rather than cut, guessed or zeroed. Ids: a tracker UUID maps to a ULID-shaped id from its SHA-256, so every device derives the same one with no table; the app keeps seeing its own id (`meta.trackerId`), so applications, expenses, debriefs etc. in localStorage keep pointing at the right show and nothing local is rewritten. Edits send only changed fields and changed meta keys (D-036). Undo after delete uses `{type}.restore`.

### D-039 · The app and the API share one origin · 2026-10-02 · default
`apps/show-tracker/worker.js` serves `tracker/` and forwards `/v1/*` to studio-api through a service binding, so the session cookie (SameSite=Lax) is first-party — iPhone Safari blocks third-party cookies, and `*.workers.dev` hosts are separate sites — and studio-api needs no CORS. Assets are served exactly as named (`html_handling: none`, `/` → `index.html`), because the default 307 from `index.html` to `/` can't be replayed from the offline cache. Local dev runs both: `wrangler dev -c apps/show-tracker/wrangler.jsonc -c workers/studio-api/wrangler.jsonc`. The `staging` env deploys a new Worker, `studio-show-tracker-staging`; there is no production env until Isaac OKs replacing `art-show-tracker` (which must keep its name, so its saved localStorage stays readable for the import).

### D-040 · Signed in to the studio, the tracker doesn't also sync to Supabase · 2026-10-02 · default
One backend for the ledger: `ASTSupabase.connect` hands the page's status and refresh hooks to the studio when the device is signed in there, and the Supabase panel is hidden. Signed out of the studio, Supabase works exactly as before. From `file://` the studio is off entirely.

### D-041 · "Deploy staging" also deploys the Show Tracker's staging Worker · 2026-10-03 · default
One manual button for step 8: after `studio-api-staging` (the app's service binding points at it), the workflow checks `tracker/studio-sdk.js` is current and runs `wrangler deploy --env staging -c apps/show-tracker/wrangler.jsonc`, creating `studio-show-tracker-staging`. The config has no production env, so the workflow cannot touch `art-show-tracker`.

### D-042 · Apps live in their own repos; this repo is the backend · 2026-10-03 · Isaac
Each app keeps its own repo and Cloudflare Worker; `Art-Talk-Back` holds `studio-api`, `packages/core` and `packages/sdk`. An app reaches the API through a service binding to the `studio-api` Worker by name (same origin, D-039), so repos never depend on each other at deploy time. Apps with no build step vendor the SDK as one classic script made by `pnpm --filter @studio/sdk bundle:classic --out <file>`; "Deploy staging" refuses an app whose copy doesn't match the SDK. The Show Tracker moves back to `yitzhach/art-show-tracker` (branch `claude/studio-platform`), keeping the Worker name `art-show-tracker` so its saved data can be imported. Its two-device test runs there against an Art-Talk-Back checkout (`STUDIO_PLATFORM`). Supersedes the `apps/` line in CLAUDE.md's layout. `apps/show-tracker/` here is removed once that branch is merged (done 2026-10-03; CI here now checks out the app repo).

### D-043 · Production API deploys by its own manual workflow · 2026-10-03 · default
"Deploy production API" mirrors "Deploy staging" for `--env production` (`studio-api`, `studio-db-prod`, `iaa-files`) and runs only when `studio-api` is typed into its confirm box. It is a new Worker and touches no existing one (`iaa-invoice-api` stays). It must run before the Show Tracker's `main` gets the studio build, because that build binds to `studio-api`.

### D-044 · Show Tracker: a sale with no show is warned about, not blocked · 2026-10-03 · Isaac
On the Money page, a sale saved with "No show" (the default while the page shows "All shows") disappeared from view as soon as one show was picked (gate 4 finding). The first Save on such a sale now shows a warning and turns into "Save with no show". Picking a show clears the warning. Pressing it again saves. A sale that already had no show saves without the warning. Blocking was rejected because a studio or online sale is still a sale. App repo only (`tracker/expenses.html`). No API change.

### D-045 · Confirm cards are pending actions held by studio-api · 2026-10-03 · default
The assistant never runs a `confirm`/`always_confirm` action itself. It *proposes* one: studio-api validates the input, checks permission and `assistant_policy`, and stores a `pending_actions` row (studio, user, action, input, expiry). The card's tap calls `POST /v1/pending/:id/confirm` from the app with the user's session, which runs it through `runAction` like any write. So a model can't skip the tap, and the policy lives on the data side (spec: "checked in studio-api, never in the prompt"). `assistant_policy` can raise an action's risk or set it to `never`, never lower it.

### D-046 · The assistant acts with the user's own session · 2026-10-03 · default
`studio-assistant` (new Worker, `studio-*` name) reaches studio-api only by service binding. It forwards the caller's session and sets `X-Studio-Actor: assistant`, which studio-api honours only on service-binding calls. Writes then log `actor_type: assistant, source: assistant` with the user's own permissions and never more. There are no assistant credentials of its own to leak or over-grant.

### D-047 · Eval set: replayed in PR CI, live on demand · 2026-10-03 · default
Each eval case holds a request, the app it came from and the expected tool calls (names + key arguments). PR CI replays recorded model replies, which checks tool generation, filtering, search, policy and the cards without a key or cost. A manual "Assistant eval (live)" workflow runs the same cases against the real models through AI Gateway and records new replies. The live run gates a model or prompt change. The cases are Isaac's own phrasing (Phase 3 OK #3), never real client data.

### D-048 · Sessions renew while in use · 2026-10-03 · default
A session used to end 30 days after sign-in however often it was used. Then the next sync got a 401, and the Show Tracker deleted its studio copy, unsent changes included (fixed in the app, see D-050's app note). Now a session past half its life (15 days left) is pushed back out to 30 days on its next request, and the cookie is sent again with a fresh Max-Age. That is one write per device per two weeks, not one per request. An artist who opens the app at least every two weeks stays signed in. A device left unused for 30 days still has to sign in again.

### D-049 · Sign-in codes: 5 an hour per address · 2026-10-03 · default
`/auth/code` used to send an email on every request and reset the wrong-code count. That let anyone flood an inbox, or keep guessing by asking for new codes. Now each address gets at most 5 codes in an hour, counted from the first one (migration 0004 adds `login_codes.sends`; `created_at` marks the start of the hour). The 6th request gets 429 with how many minutes are left. Every address gets the same answer, known or not, so a 429 reveals nothing about who has an account. Still 6 tries per code (D-019), so at most 30 guesses an hour per address. A 30-second gap between codes was tried and dropped: the two-device test signs in twice within seconds, and the hourly cap is what protects.

### D-050 · Sync stays inside D1's per-request query budget · 2026-10-03 · default
A Worker may run 50 D1 queries per request on the free plan (1,000 on paid). Pull read each changed record with its own query: 203 queries for one page of 200. Push ran about 5 per op with up to 200 ops. An outbox or import of more than a few records would fail with a 500, and the SDK would then retry the same batch forever ("Sync problem"). Now pull reads records per type, 50 ids per query (7 queries for 200 changes). Push answers only the first `SYNC_PUSH_MAX_OPS` (6) ops; the rest get no result and are sent again (worst case measured at 38 queries). The SDK sends 6 at a time (`PUSH_BATCH`, a test keeps the two equal). The old SDK already resent unanswered ops. The app's import zipped results by position, so it was changed to loop until every op is answered. **Deploy order:** the app (with the new import) before the API, or a re-import from an old copy reports a partial import as finished. Tests count queries with a wrapped D1 (`countingEnv`).

### D-051 · File downloads can't run script on the app's origin · 2026-10-03 · default
Apps and the API share one origin (D-039), and `/v1/files/{id}/content` served a file inline with whatever type the uploader declared. An uploaded HTML or SVG file opened from a link would run as a page on the app's origin, with the viewer's session. Staff could use that to act as the owner. Now only pictures, sound, video, PDF and plain text are shown inline. Everything else downloads as an attachment, and every file response carries `X-Content-Type-Options: nosniff` and a sandboxing `Content-Security-Policy`.

### D-052 · The assistant's tools are served by studio-api, from the registry · 2026-10-03 · default
`GET /v1/assistant/tools?app=` builds the tool list from the action registry: each action's Zod input becomes its JSON schema (`z.toJSONSchema`, input side), its name loses the dot (`sale.create` → `sale_create`), and its description says when the artist confirms with a tap. The list keeps only actions tagged for the app (`apps` on the action; `app=studio` gets all of them), that the caller's role allows, and that the studio hasn't set to `never`. It is sorted, so the prompt prefix stays cacheable, and `search` comes first. The registry stays in studio-api. This replaces the plan's "move the registry to packages/core": studio-assistant asks studio-api, so the rules never leave the data side. Internal actions (`internal: true`: proposing, resolving, appending to the thread) are never tools and can't be run by name.

### D-053 · The conversation is stored exactly, append-only · 2026-10-03 · default
`assistant_messages` keeps each turn's Messages API `role` + `content` as sent and received, thinking blocks included, and the next turn replays them unchanged. Newer Claude models check that earlier turns were not edited (an edited history is refused for accounts created after 2026-08-31), and the same thread follows the artist across devices. A thread stays open for 12 quiet hours or 60 messages, then a new one starts: nothing is trimmed from an old one. A turn that fails part-way stores nothing, so a thread never ends on an unanswered tool call. A person can read the thread; only studio-assistant can add to it.

### D-054 · v0 runs on one model: Sonnet 5.5 at low effort · 2026-10-03 · default
The spec's default is Haiku 4.5 for routing and simple requests, Sonnet 5.5 for planning. Phase 3 has no jobs to plan, so v0 sends everything to `claude-sonnet-5-5` at `effort: low` (fast chat; text between tool calls stays hidden). It goes through AI Gateway when `AI_GATEWAY_URL` is set, using the official `@anthropic-ai/sdk`. If the model declines on safety grounds, the server-side refusal fallback (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) reruns the request on a fallback model inside the same call. Routing simple requests to `claude-haiku-4-5` comes when the live eval shows Haiku passes the same cases: switching is the `ASSISTANT_MODEL` variable. Haiku gets no effort setting and no fallback (it rejects both).

### D-055 · Autonomy details (amends D-045) · 2026-10-03 · default
- A studio may lower `confirm` to `auto`, as the spec's autonomy table implies (e.g. let the assistant mark sold without a tap). `always_confirm` can only stay there or become `never`. D-045 said levels could only be raised.
- Setting any `*Cents` field is at least `confirm`, whatever the studio chose.
- Logging and changing a sale is `confirm`, like marking sold.
- The assistant changing its own policy is `never`, fixed.
- The limits apply on every route the assistant can reach: plain REST writes and `/actions/{name}` get 428 `needs_confirmation`. The assistant may not push a device outbox.
- A card's lines are written by studio-api from the input, with linked ids turned into names and money formatted, beside the model's one-line summary. A card can't say one thing and do another.
- Confirming runs the action with the card's id as the op id, so a double tap replays instead of writing twice. Cards expire after 24 hours. Only the person the assistant acted for can answer a card, and never the assistant.
- An edit or delete the model sends without `version` uses the current one, and the card fails with 409 if the record changes before the tap.

### D-056 · A change across both repos is tested as a pair · 2026-10-03 · default
Each repo's CI looks for a branch of the same name in the other repo: Art-Talk-Back's `show-tracker` job checks out art-show-tracker's branch, and the app's CI checks out Art-Talk-Back's branch, falling back to `main` and the default branch. Before this, an SDK change made Art-Talk-Back's CI red (the app's `main` still had the old bundle) until the app merged first, and nothing tested the pair together. Merge order still matters when the API changes a contract (D-050: the app first).

### D-057 · Claude ships merges and deploys; every deploy has an undo · 2026-10-03 · Isaac
Isaac added the rule to CLAUDE.md himself (Shipping): Claude may merge its own pull requests once tests pass and let deploys run, app before platform; secrets, spending money, deleting data or Workers and a new Worker's first deploy stay his. Applies to every app repo on the platform.
- "Deploy production API" now also runs after a green CI run on a push to the default branch, deploying exactly that commit. Running it by hand still works.
- Before migrating, it writes a D1 Time Travel bookmark and the live Worker version to the run summary, and won't migrate without the bookmark.
- Undo: revert the pull request (redeploys itself), or the manual "Roll back production" workflow (`code`: `wrangler rollback`; `database`: `d1 time-travel restore` to a bookmark, Isaac's OK first).
- Auto-merge needs a ruleset requiring CI on each default branch, or it merges at once. Recipe and setup clicks: `docs/SHIPPING.md`.

### D-058 · Each turn tells the assistant how its cards ended · 2026-10-05 · default
The artist answers a card by tapping, outside the conversation, so the stored thread still ends at "tap Confirm". On staging the model then told Isaac a confirmed sale wasn't saved. Each turn's context line now lists the five newest cards and their state (waiting, confirmed and saved then, cancelled, expired; "saved then" because the artist may delete it later, so the model searches before calling a request a duplicate), read from `GET /assistant/proposals?status=all` (additive). The thread stays append-only (D-053): the line is part of the new user message, not an edit of an old one.

### D-059 · A turn that leaves only confirm cards ends without another model call · 2026-10-05 · default
A sale took three model calls: search, the tool call that leaves the card, and a sentence describing the card. The card already shows what it will do (studio-api's lines plus the model's card_summary), so when every tool call in a step left a card, the turn ends there and the thread ends on that tool result (the next user message follows it; the API joins them). About a third fewer calls per sale. A step with a search, a "done" or an error still goes back to the model.

### D-060 · Shorter conversations, and past ones you can open · 2026-10-05 · default
Every turn re-sends the whole thread, so long threads cost more per message. A new thread now starts after 4 quiet hours or 40 stored messages (was 12 h / 60, D-053); a sale is about five. The panel suggests a new chat after 8 messages from the artist. Old threads are kept: `GET /assistant/threads` lists my 20 newest by their first words, `GET /assistant/thread?id=` opens one, and a chat body's `threadId` carries it on (it becomes current again). Append-only is unchanged.

### D-061 · Booth Studio's part of Phase 5 comes before Phase 4 · 2026-10-05 · Isaac
Isaac moved the `placements` scene format, and Booth Studio's sign-in and sync through it, ahead of Phase 4. Only Booth Studio's part: the place-art job, ar-wall-placer, voice and the Inspiration Board stay in Phase 5's order. Phase 3 stays open (its gate waits on Isaac's run and requests). He also approved: Booth Studio may have studio sign-in and sync (replacing the app's own "no accounts, sync or AI calls" rule; its share links stay as they are), `docs/SHIPPING.md` applies to booth-studio, and Claude does the first deploy of `studio-booth-studio-staging`. Plan: `docs/phase-5-booth.md`.

### D-062 · A placement is one scene: real sizes and images in columns, positions in the app's format · 2026-10-05 · default
`placements` (migration 0006) holds one scene per row: `kind` (`booth` or `wall`), `name`, the space's real size (`width`, `depth`, `height`, `size_unit`), `format` (who wrote the scene and its version, e.g. `booth-studio/1`), `scene` (JSON: the positions and everything else, in that format) and `images` (JSON: the manifest — each image's key in the scene, its studio file id, pixel size, bytes, type, role). Booth Studio's scene is its schema-1 project with the images taken out, so a synced project turns back into a backup without translation. A generic list of placed items for ar-wall-placer is not built: when it comes it is an additive column (or its own `format`), and the row already has the parts every scene needs. Sizes are capped because the activity log keeps a write's before and after in one row and D1 rows stop at about 2 MB: `scene` at 600,000 characters of JSON and `images` at 400 entries, so before + after stays under 1.5 MB. A bigger project stays on the device and the app says why.

### D-063 · A scene's images are studio files attached to its placement · 2026-10-05 · default
Images never go inside rows. Each is uploaded with the signed upload link (`/files/upload-url`, PUT, `attach`), attached to the placement (`file.attach` now accepts `placement`), and named in `images` by file id. The app uploads only after the placement exists on the server (attach checks it), then records the file ids with an ordinary update. A device that pulls a placement downloads the files it doesn't have through `download-url`; thumbnails are made again on the device, not stored. A booth's originals can run to hundreds of MB, so they go one at a time, each under `MAX_FILE_BYTES`, and never through a sync push.

### D-064 · Two devices editing one scene: the studio keeps its copy, the device gets a card · 2026-10-05 · default
`scene` is one field, so the same project changed on two devices conflicts as a whole (D-028's rule for one field): the server keeps its value, the second device shows the studio's copy and a "review change" card with "Use this device's" (which saves the device's copy over it). The app also catches the case the server can't see — a pull lands while the project has unsaved edits — and shows the same card instead of letting the next save overwrite the other device. Merging per key of the scene, like `meta` (D-036), is possible later if this proves too coarse.

### D-065 · Pull stops early when placements would make a page too big · 2026-10-05 · default
A pull page is up to 200 changes; 200 placements at their cap would be about 140 MB. Pull now measures the placements in a page first (`length(scene) + length(images)`, one query per 50 ids) and ends the page once it passes 8 MB, with `hasMore` and the cursor at the last change it kept (always at least one). Other record types are small and are not measured.

### D-066 · Apps with a bundler vendor an ES-module build of the SDK · 2026-10-05 · default
Booth Studio uses Vite and ES modules, so `pnpm --filter @studio/sdk bundle:esm --out <file>` builds the same entry as `bundle:classic` (`src/browser.ts`) as one ES module, with the same `--check`. The app vendors it (`src/vendor/studio-sdk.js`) and CI in both repos fails when the copy is out of date. The classic bundle's output is unchanged, so the Show Tracker's copy still matches. Booth Studio needs no new SDK code: uploads use `ApiClient.request`, and the scene's conflict rules live in the app (D-064).

### D-067 · Booth Studio's staging Worker has no share links · 2026-10-05 · default
`studio-booth-studio-staging` (Booth Studio's `env.staging`, deployed by "Deploy staging" like D-041) binds `API` to `studio-api-staging` and nothing else: no R2 bucket, rate limits or cron. Its `/api/*` share routes answer 503 ("Sharing is not set up on this server.", as they always did without a bucket), so staging can never write to the production `booth-studio-shares` bucket and no new bucket was created. If Isaac wants share links on staging, an R2 bucket `booth-studio-shares-staging` is the one addition.

### D-068 · The production assistant deploys by its own manual button · 2026-10-05 · default
"Deploy production assistant" (`.github/workflows/deploy-production-assistant.yml`) deploys `studio-assistant` (env.production, bound to `studio-api`), sets its model key and shares one `ASSISTANT_KEY` with `studio-api`, the way "Deploy staging" does for staging. It runs only by hand, with the word `studio-assistant`: the first production deploy of a new Worker, and the model spending that starts, are Isaac's (CLAUDE.md → Shipping), and later runs stay deliberate because each one is a change to what the assistant can do for a signed-in artist. It never migrates. Undo is a Worker rollback in Cloudflare. Booth Studio's assistant panel (phase-5-booth.md, stage 2) waits on its first run.

### D-069 · Search finds booths by name, without reading their scenes · 2026-10-05 · default
`GET /search` and the assistant's `search` tool learn `placement`: a booth (or wall) is found by words of its name, with its kind and real size as the detail line, so "open my Winter Park booth" resolves to an id like a show or a sale does. Placements are read with their summary columns only: a scene can be 600,000 characters and a search needs none of it. Part of stage 2 of `docs/phase-5-booth.md` (step 9a), held with it until "Deploy production assistant" has run.

### D-070 · Booth actions run Booth Studio's own scene code, vendored into studio-api · 2026-10-05 · Isaac
Isaac approved scene-level booth actions (phase-5-booth.md 9b, "Needs Isaac's OK" #5) so the assistant, and later any AI agent, can build a booth and change one thing in it — move a table, hang a wall at 60″, resize the booth — without resending a 600 KB scene. His aim is wider (step 10): a booth from a photo or a sketch, a show floor from a show's map, and the app driven by asking. So that studio-api never holds a second copy of the format, Booth Studio owns the scene logic: `src/scene-ops.js` (describe, apply a list of ops, build from a spec, and the op catalog with each op's JSON Schema) on top of the app's own `validateProject`, quick start and arranging code, all pure. Its `npm run bundle:scene` builds one ES module that studio-api vendors as `src/vendor/booth-scene.js`; CI fails when the copy differs from the app's build, the way the SDK copy is checked the other way (D-066). Every result passes `validateProject` before it is written, so an edit made by the assistant opens in today's app like one made by hand. Actions: `placement.edit` (ops, confirm), `placement.build` (a new booth, confirm), and the read tool `describe_booth`. The format is versioned by `format` (`booth-studio/1`); an op on a scene in another format is refused. Stage 2's platform parts (9a search, 9b these actions) ship now rather than waiting for D-068: they are additive, nothing calls them until an agent (through `POST /actions/{name}`) or the assistant does, and an agent can use them without the assistant. Only Booth Studio's panel (9c) waits for "Deploy production assistant".


### D-071 · Pictures reach the model with one message and are never stored · 2026-10-07 · default
For 10a (phase-5-booth.md), `POST /assistant/chat` takes up to three pictures with a message (`images: [{ mediaType, data }]`, JPEG, PNG, WebP or GIF, base64, about 1.5 MB each; the app shrinks a photo to 1568 px on its long side first, the size the model reads at full detail). The model sees them as image blocks ahead of the message's text in that turn only. The stored thread keeps a short note in each picture's place (`PICTURE_NOTE`), not the picture: a picture re-sent with every later turn would cost its tokens each time and could outgrow a stored row, and D-053's "exactly as sent" covers the words, not attachments. So the prompt has the model say in a few words what it read from a picture when it acts on one, and later turns work from that. A picture alone is a message ("(picture attached)"). No change to studio-api or its contract: the assistant Worker only. Pictures go nowhere else; keeping them (R2 through `file.attach`) waits until something needs a picture after its turn.

### D-072 · The app sends the assistant a map of its own screens · 2026-10-07 · default
Isaac asked Booth Studio's assistant how to save a booth and it said it couldn't see the app's buttons; he wants it to know where everything is and tell people what to tap. `POST /assistant/chat` takes `appMap`: the app's own list of its tabs, bars and buttons, one place per line ("Export · Keep your work: Download project backup, …"), up to 15,000 characters. Booth Studio builds it from its tool search index, the same one "Find a tool" uses, so it never drifts from the app and nothing here holds a copy. It goes in the system prompt after the app's guide, between a fixed `MAP_INTRO` and `<app_map>` tags as data: the app sends the same map each turn, so the prompt still caches. The panel also adds a sync `note` to the booth on screen when the studio doesn't have it as shown (made before signing in, offline, refused…), which the context line carries, so the assistant says what to tap rather than that the booth doesn't exist. Booth Studio's guide now says it saves by itself on the device. The Show Tracker can send its own map the same way later.

### D-073 · The app map's intro is the same for every app · 2026-10-07 · default
The Show Tracker now sends `appMap` too (D-072): the menu's pages, then the controls on the page open, by their own labels. `MAP_INTRO` had told the model to suggest Booth Studio's "Find a tool" box when something wasn't in the map, which the Show Tracker doesn't have. That line moved into Booth Studio's guide; the intro now only says to say so. Assistant Worker only: production gets it with the next "Deploy production assistant".

### D-074 · The assistant adds and changes figures for scale · 2026-10-07 · Isaac
Isaac asked Booth Studio's assistant for "a second man, looking to the left, 7 feet tall", and it said the app has no person figure. The scene ops now include add_person, change_person and remove_person (booth-studio `src/scene-ops.js`, vendored here as before, D-070): kind, place, height (48–84″), facing as `looks` (left, right, front, back, seen from the entrance) or exact degrees, raised off the floor, hidden. `describe_booth` lists the figures. The figures' kinds and limits moved to booth-studio `src/people-kinds.js` so the bundle never loads three. Ships as a pair, platform first.

### D-075 · The assistant can take the artist to a place in the app · 2026-10-07 · Isaac
Asked "can you open the layout tab for me?", the assistant said it couldn't; Isaac wants it to open the tab and take him to the tool, even when it doesn't make the change (step 10c). An app that can do this says so with `commands: ["open"]` on `POST /assistant/chat`; only then does the model get `open_in_app` (`place`, optional `control`, copied from the app's map, D-072). The assistant Worker doesn't send it to studio-api: it emits an `open` event and tells the model nothing was changed. The app finds the place in its own tool index and shows it (opens the tab, scrolls, highlights), never pressing a button, so this needs no permission or card. Booth Studio first; the Show Tracker can add it the same way.

### D-076 · The assistant finds shows by date, and reads one show whole · 2026-10-07 · default
Isaac asked the Show Tracker's assistant "what art shows need to be applied to in the next week?" and it said it could only look shows up by name. `GET /shows/dates` lists shows by `applyBy` (the tracker's apply-by date, kept in `meta` per D-038) or `startsOn`, soonest first, with an inclusive `from`/`to`, a comma-separated `status`, and at most 50; shows the tracker hides (`meta.hidden`) are left out, and an apply-by that isn't YYYY-MM-DD never matches a range (it is kept as typed, D-038). Each item is small: name, place, status and the tracker's own word, dates, fees and the application link. The Show Tracker's assistant (and app=studio) gets two read tools from studio-api's list, like describe_booth (D-070): `find_shows` on that route and `get_show` on `GET /shows/{id}`, each only with `shows:read`. Its prompt gets a Show Tracker guide: date questions are find_shows, and an answer of several shows is one line each, soonest first, with the date and link — the one time a list is right unasked. The panel shows plain text, so links aren't tappable yet and a show isn't a button; making them so is app work in art-show-tracker. Shows the artist hasn't saved in the tracker (its catalogue) aren't in studio-api and aren't found.

### D-077 · The app sends the reference data it holds, and the Show Tracker sends its deadlines · 2026-10-07 · Isaac
Most shows Isaac can apply to are in the Show Tracker's catalogue (`catalogue.json`, shipped with the app), not in studio-api, so find_shows (D-076) can't answer "what do I need to apply to this week?" for them; Isaac wants every catalogue show with a deadline that week, not only hearted ones. `POST /assistant/chat` takes `appData`: reference data the app holds, as text, up to 20,000 characters, placed in the system prompt after the app map under `DATA_INTRO` (it changes at most daily, so it still caches; nothing is stored in the thread). The Show Tracker sends the catalogue's apply-by deadlines from today for 45 days — id, name, place, apply by, show dates, link, and whether it's hearted or on the ledger — and nothing personal beyond hearts. The Show Tracker guide reads both lists: a week's question is every catalogue show due then plus find_shows for the ledger. In the app, links in replies are tappable and each catalogue show a reply names gets an "Open" button (art-show-tracker, `browse.html#show=<id>`). Studio-api is unchanged by this; the assistant needs a "Deploy production assistant" run, and an older assistant ignores `appData`, so either side can ship first.

### D-078 · Artist OS (fineartos) joins the platform: sign-in and the assistant · 2026-10-07 · Isaac
Isaac: sign-in for Artist OS is fine, ideally staying signed in on a device, and he wants the same assistant as his other tools with near-full access — see folders, open windows, create a file and save it where and as what he says. Plan in `docs/phase-6-fineartos.md`. Sign-in is the studio email code on the app's own origin through a service binding, as Booth Studio (D-061…D-067); the existing 30-day session that renews on use is what keeps a device signed in, so nothing new there. Signed out, Artist OS stays offline and unchanged.

### D-079 · In v1 the assistant works on Artist OS through the app, records stay on the device · 2026-10-07 · default
Artist OS keeps every record in IndexedDB; moving commissions, invoices, books, clients and notes into studio-api is a phase of its own. So the app declares `deviceActions` to the assistant (D-075's `open_in_app` made general): the model calls one, writes come back as a confirm card the app runs with its own functions, reads are answered by the app. Fastest route to "do it for me" without a migration; the cost is that agents can't touch Artist OS with the app closed until its records sync. Revisit when that sync is planned.

### D-080 · An optional password beside the emailed code · 2026-10-08 · Isaac
Isaac asked to be able to choose his own password, and picked "code, then optional password": the first sign-in is still the emailed code; once signed in, Studio account offers a password (at least 10 characters) to use next time instead (`PUT /auth/password`, `DELETE /auth/password`, `POST /auth/password/login`; `Me.hasPassword`). The code always still works, so a forgotten password is never a lock-out and there is no reset flow. Stored as PBKDF2-SHA256, 100,000 rounds (the Workers cap), 16-byte salt, in `users.password_hash` (migration 0007). Five wrong passwords in a row lock password sign-in for that address for 15 minutes; a wrong password, no password and no account all get the same 400, and the hash is worked either way. Setting a password signs out every other session. These routes write `users` and `sessions` directly like the rest of sign-in (no studio, so no action or activity_log), and are exempt from the tenancy sweep like `/me`.

### D-081 · The assistant can apply a look and Make it beautiful · 2026-10-20 · default
Booth Studio's Rev 1 gave the app named looks (Gallery white, Convention hall, Outdoor fair, Warm evening) and "Make it beautiful" (the venue's look, every wall hung evenly on the 60″ line, the spotlights aimed at the work), but the assistant could only point at those buttons: "make my booth look good" had no op. Two booth ops now do what the buttons do, from the app's own code as every booth op does (D-070): `apply_look` (one of the four looks) and `make_beautiful` (an optional look instead of the venue's), each with a card line in the app's words. The same change lets the assistant see the lighting and set it by hand: the booth summary (`describe_booth`) carries a `lighting` block (the look the booth is in while every value still matches one, the environment, the ambient level, each spotlight's temperature and brightness, an art-show booth's light bar on the app's 0–100 scale; never where a spotlight hangs), and `set_lighting` sets those within the app's slider ranges and on their steps, the light bar switched on or off as well. To get there the app moved its environment presets out of the file that imports three.js into a pure one, so `polish.js` joins the scene build; the build grows from 98 KB to 113 KB. Nothing changes in the assistant Worker: it reads the op catalog from studio-api's tool list (`GET /assistant/tools`), so the ops reach the model when studio-api deploys. Default, not asked: it is the owner's own feature reaching the assistant through the path D-070 set up for exactly this.

### D-082 · Studio Wall joins the platform as the Inspiration Board · 2026-10-24 · Isaac
Isaac approved Studio Wall's backend and assistant plan (Studio Wall `docs/backend-and-ai-plan.md`) on 2026-10-24: its boards, cards and comments move into studio-api; owner sign-in is the studio's email code or password inside the app, with Cloudflare Access left in front during the move; client links are rebuilt in studio-api at the same `/s/<token>` address; the old D1 `studio-wall-sync` and R2 `studio-wall-files` stay read-only for 30 days after the switch and only Isaac deletes them; automatic tags are "not now". Plan here: `docs/phase-5-studio-wall.md`. Same shape as Booth Studio (D-061…D-067): the app's own repo, a service binding `API` → `studio-api`, platform first because the app needs a new contract.

### D-083 · Boards, pins and board_feedback, in the platform's shape · 2026-10-24 · default
Migration 0008 adds `boards` (name, description, cover_pin_id, position, comments_enabled), `pins` (board_id, file_id, source_url, source_credit, is_own, note, tags and palette as JSON arrays, kind image/idea/link, title, linked_type/linked_id, contributor_name, deleted_by) and `board_feedback` (board_id, pin_id, text, starred, author_name: a comment has `starred` null, a star true or false). Studio Wall's local `share_settings` and `visibility` are demo settings and are dropped; sharing comes back as `shares` in stage 5. Card annotations stay in `meta` (the app owns that format), capped with the rest of `meta` at 100,000 characters so a logged write stays small. Records keep their Studio Wall ULIDs, so the library import is repeatable. Empty text is `null` here, not `''`; the app's adapter maps it. `linked_type` is `artwork` only until commissions exist. A card's image is one studio file in `file_id`, checked to be in the caller's studio; copies share it (D-085).

### D-084 · Studio Wall's actions, with the plan's autonomy levels · 2026-10-24 · default
Board, pin and feedback each get the usual create/update/delete/restore (so REST, sync and undo work as for every record), plus `pin.save` (1–50 cards, all or nothing), `pin.move`, `pin.copy` (credits kept, file shared; optional `newIds` so a device's copies keep the ids it gave them), `pin.link`, and `feedback.star` (sets a value rather than toggling, so a repeat changes nothing). The plan's `feedback.add` is `feedback.create`. Levels follow the plan: saving a card or a note is auto; editing, moving, copying, linking and restoring are confirm; every delete is always confirm. That needed one new option on the generic record actions, a separate level for update. All are tagged `apps: ["studio-wall"]`, so only Studio Wall's assistant gets them as tools (D-052). Permissions are `boards:read|write|delete`: staff read and write, only the owner deletes (D-023). Deleting a board deletes its live cards in the same batch, and restoring it brings back the cards deleted with it (same `deletedAt`), the way Studio Wall already behaves; one undo reverts the lot (D-027). Restoring a card clears `deletedBy` and is refused while its board is deleted ("Restore its board first"); the app's own rule of sending such a card to the Inbox stays in the app.

### D-085 · A card's image is a studio file attached to the card · 2026-10-24 · default
As for placements (D-063): the app uploads through `file.upload`, puts the file's id in the card's `fileId`, then `file.attach` with `entityType: "pin"`. Attaching never changes the card, so the device's version stays valid. A copied card points at the same file; the file stays attached to the card it was uploaded for. Metadata stripping and client-link image delivery move here with client links (stage 5).

### D-086 · Record lists filter by any declared column · 2026-10-24 · default
`/v1/pins` and `/v1/feedback` are read per board (`?boardId=`). The record list route used to know only `status`; it now applies each declared filter as an equality on the column of the same name, so the existing `status` filters work as before and a new filter needs no new code.

### D-087 · Studio Wall syncs by comparing, not by hooking its actions · 2026-10-26 · default
Studio Wall's local data layer keeps whole-library undo/redo (it restores snapshots without new `updated_at`s), so translating each local action into an op would miss changes. Its adapter (Studio Wall `src/studio.ts`, stage 3) instead compares every local record with the SDK's copy against the last state the two agreed on (a hash per record, kept per browser): only the device moved → the op that makes the studio match (create, update with the changed fields only, delete, restore); only the studio moved → merged into the device through `library.merge`; both → the studio keeps its copy and a review card offers the device's (as D-064). Deletes go last, cards before boards, and cards deleted with their board go with the board's delete or restore (D-084). A card's picture goes up after its card exists, then `fileId` is set (D-085). The SDK and the platform are unchanged.

### D-088 · On Studio Wall, only new work goes up before the import · 2026-10-26 · default
As in Booth Studio and the Show Tracker, nothing older goes up without the artist asking: after a device switches to studio sync, the studio gets the records it already has, what is made on that device from then on, the device's Inbox (mapped onto the studio's Inbox if it already has one, so every device shares one), and whatever those need (a new card's board, a comment's card). Older boards wait for stage 4's "Import my library".

### D-089 · Old sync or studio sync, one per device · 2026-10-26 · default
Studio Wall's plan asks for a setting that picks old sync (`/api/sync`, behind Cloudflare Access) or studio sync per device, old by default. Signing in to the studio changes nothing; switching reloads the app so only one of the two ever runs in a page. Client links still live on the old Worker's D1 until stage 5, so a device on studio sync says they need old sync rather than making links its boards wouldn't back.

### D-090 · Client links answer from studio-api at the same address · 2026-11-02 · default
Studio Wall stage 5. The client page (`/s/<token>`) and its requests (`/api/s/<token>/*`, the paths Cloudflare Access already lets through) stay as they are. Studio Wall's Worker forwards a request for a token studio-api knows to `/v1/public/shares/<token>/*` through its `API` binding; studio-api answers in the old Worker's JSON (`board`, `permission`, `expires_at`, `pins` with `file_ref`, `comments`, `starred`), so the page needs no change and looks the same. A token the old D1 still holds is served by the old code until stage 6, so no link a client has stops working.

### D-091 · A link's token is derived, never stored · 2026-11-02 · default
The token is HMAC-SHA256(SIGNING_KEY, "share\n" + share id) in hex: 64 characters, inside the old links' `[A-Za-z0-9_-]{32,64}`. `shares.token_hash` keeps its SHA-256 to find the link; the database alone can't open any link. The owner's list recomputes the token, so "Copy" keeps working for older links (the old Worker stored tokens in plain text). Rotating `SIGNING_KEY` turns every link off.

### D-092 · A client is a guest, marked in created_by · 2026-11-02 · default
What a client writes through a link (comments, stars, cards, removals) is written by internal actions run with a guest actor: `created_by` / `actor_id` `guest:<id>` (the page's per-browser id, as on the old Worker), `actor_type` `user`, source `app`. No new actor type: the `actor_type` CHECK in 0001 and 0008 would need four tables rebuilt in production. Every guest write still goes validate → share check → write → `activity_log`, so devices pull it and the owner can undo it. Unlocking a password link (`share_sessions`) and wrong tries (`share_attempts`) are written directly, like sign-in sessions and limits.

### D-093 · Client cards go straight onto the board, within limits · 2026-11-02 · Isaac
Isaac's answer to Studio Wall's open decision 6: no approval step. Limits carried over from the old Worker: up to 10 images a request, 10 MB each, 25 cards per client and 100 per board in 24 hours; 60 comments and stars per client an hour; 10 wrong passwords per address per link in 15 minutes; an unlocked link stays open in that browser 30 days or until it expires. A board with comments off makes every link view only. A link to chosen cards also shows the cards its clients add.

### D-094 · Pictures lose hidden metadata in studio-api · 2026-11-02 · default
`lib/strip.ts` (Studio Wall's `worker/strip.ts`, unchanged) removes GPS, camera, dates and edit history from JPEG, PNG and WebP without re-encoding. A client's added picture is stripped before it is stored, and every picture a link serves is stripped on the way out, because the owner's own uploads keep theirs in the studio (private to the studio). Added files are checked by their bytes (JPEG, PNG, WebP, GIF, HEIC), never by the declared type.

### D-095 · Making a link isn't an assistant tool yet · 2026-11-02 · default
`share.create` takes the link's password, which would sit in a confirm card (`pending_actions`), so the assistant can't run it (`assistant: never`) until stage 7 decides how. `share.revoke` is a tool for Studio Wall's assistant at always-confirm, as the plan has for anything a client sees.

### D-096 · Site 3.0: a public studio site, rebuilt from nothing, sold to other artists later · 2026-11-10 · Isaac
Isaac asked for isaacandersonart.com to be rethought from the ground up and owned as new code: easy to browse, an assistant that answers questions and shows works in the chat ("show me pieces with blue" → the pieces → one tap makes a page of them, chats saved), easy reach to the artist for purchases and custom orders, fast on phones, connected to his other tools (the wall tool first), and a product for other artists, galleries and shows with his site as the demo. The aim is that an artist no longer needs a marketplace that keeps a large share of each sale. Plan and stages: `docs/phase-6-site.md`. Nothing is built until Isaac approves the drawing. Only the look, the writing and the photographs carry over from the current site (`yitzhach/IA-ART-Claude-Code`, a design-prototype export that compiles each page in the visitor's browser).

### D-097 · Site 3.0 is its own app repo on the platform, one engine for every studio · 2026-11-10 · default
As D-042: the site engine lives in a new repo (working name `studio-site`, Worker `studio-site`), and its data and assistant stay here. One Worker serves each studio by hostname and reads through `studio-api`; the studio comes from the hostname's record, never the request. A studio picks a template; the current look is the first. Names are Isaac's to change (open question 2).

### D-098 · What a visitor can do without signing in · 2026-11-10 · Isaac
Isaac took the defaults: no sign-in to chat; an email only to keep history across devices or to send an inquiry; the assistant is clearly an AI ("the studio's assistant") and says only what the studio's records hold, handing anything else to the artist. He added: text, email and call are all offered for reaching him. A visitor is a guest actor as in D-092.

### D-099 · Buying is per piece, through Stripe · 2026-11-10 · Isaac
A piece with a listed price gets card checkout; a piece without one shows "price on request" and an inquiry. Commission deposits are taken online. Isaac has no Stripe account yet and will open one; keys go in through a secure form at stage 4, never a chat. Checkout is Stripe's hosted page, so no card data touches the platform.

### D-100 · The site assistant's budget is $10 a month, capped · 2026-11-10 · Isaac
Isaac's budget for the site's AI is about $10 a month, to be raised if it earns more than it costs. The plan meets it by doing the costly work once per artwork (drafted description and tags; colours by code), reading a cached catalogue digest per visitor turn, limiting each visitor, and capping the month per studio: at the cap the chat becomes plain search plus "ask the artist" and the owner is told. Running the visitor assistant on Haiku 5.5 is proposed, not decided: the model is Isaac's call (open question 1).

### D-101 · The catalogue is built in stage 1; the wall tool starts from AR-WALLE · 2026-11-10 · Isaac
There is no catalogue: stage 1 builds it on the existing `artworks` table, importing the current site's images as drafts for Isaac to approve. About-page facts follow after launch. AR-WALLE (USDZ built in the browser, Apple AR Quick Look, iPhone only) is the live wall view; Isaac will check which repo has the uploaded-photo version for other devices.

### D-102 · Site 3.0's ten open questions: the defaults, except the wall tool · 2026-11-10 · Isaac
Isaac said "default on all" except question 10. So: (1) the visitor assistant runs on Haiku 5.5, moving up only if stage 3's answers fall short; (2) the product's working name is "Studio Site"; (3) other artists pay a flat monthly fee, no commission, amount set at stage 7; (4) shipping is a flat rate at checkout for small works and a quote within two working days for large ones; (5) returns within seven days on available works, none on commissions, Stripe calculates tax; (6) prices are shown per piece, and a sold work hides its price and offers "commission one like this"; (7) the studio's number is on the site for text and call, calls 9–6 in the studio's time zone; (8) originals and commissions now, the catalogue ready for editions; (9) collector outreach starts from the Show Tracker's clients. Recorded in `docs/phase-6-site.md`.

### D-103 · The photo-based wall tool is Isaac's "Art Wall" repo; which repo is unconfirmed · 2026-11-10 · needs Isaac (stage 5)
Isaac's answer to question 10: the uploaded-photo wall tool is the repo he calls "Art Wall". No repo in his GitHub list has that name. By name the best match is `yitzhach/SEEWALLE` (the sibling of the live `AR-WALLE`), runner-up `yitzhach/home-layout`; `ar-wall-placer` is not in the list. This session could not open either repo, so the guess is from names only. Nothing uses it before stage 5, which starts by Isaac confirming the repo and the session reading it.

### D-104 · Approving a work is publishing it · 2026-11-10 · default
Stage 1 adds no separate review state. A work is a draft until `public` is set; AI-drafted text is written straight into the work's fields by the assistant (actor `assistant`) and shows as "drafted by the assistant" until Isaac edits or approves it. "Approve" sets `public` (and a slug if missing) in one action, `artwork.publish`; "Unpublish" clears it. The public routes return only public, undeleted works of the studio named in the path. Simplest thing that meets the gate's "approved … and returned by the public list".

### D-105 · The owner's catalogue screens live in the site's repo, so its staging Worker first deploys in stage 1 · 2026-11-10 · default (Isaac's click for the first deploy)
"Add a work from a phone" needs a signed-in screen. Putting it in an existing app would tie the catalogue to a tool it doesn't belong to, so stage 1 starts `studio-site` with only the owner's area (`/studio/works`), signed in with the studio's email code like Booth Studio. The public pages wait for stage 2. A new Worker's first deploy is Isaac's, so the first deploy of `studio-site-staging` moves from stage 2 to stage 1.

### D-106 · Image sizes are made in the owner's browser and served publicly only for public works · 2026-11-10 · default
At upload the owner's browser makes WebP copies at 480, 960 and 1600 px wide (the original is kept, studio-only) and reads a colour palette by code. They are stored with the file in R2 (`<key>@960.webp`); the file row lists its sizes in `meta`. `GET /v1/public/studios/{slug}/images/{fileId}/{width}.webp` serves a size only when the file belongs to a public work of that studio and isn't locked, with hidden metadata stripped (D-094) and a long cache. No paid image service.

### D-107 · The site's repo is IA-ART-SITE-REPO; the Workers keep the name studio-site · 2026-11-11 · Isaac
Isaac created the app repo as `yitzhach/IA-ART-SITE-REPO` (public) instead of `studio-site`, and approved stage 1's plan. The brief keeps "studio-site" as the engine's working name and the Workers stay `studio-site` and `studio-site-staging`. Its README came first, on `main`. Art-Talk-Back's "Deploy staging" deploys `studio-site-staging` from the site's branch of the same name (else its `main`), so the Worker's first deploy is Isaac's one click on that workflow (D-105).

### D-108 · The assistant drafts a work's words from its own Worker; studio-api never calls the assistant · 2026-11-11 · default
The plan had `POST /v1/artworks/{id}/draft` ask for a draft, but studio-api has no binding to studio-assistant and shouldn't (the assistant reads and writes through studio-api, never the reverse). So the app asks the assistant: `POST /assistant/draft { artworkId }` through the site's `ASSISTANT` binding, answered 202 while the job runs. The job reads the work and its cover at 960 px through studio-api as the signed-in person, asks `DRAFT_MODEL` (Haiku 5.5) for description, tags (≤ 12), a collection from the studio's list (`GET /v1/artworks/collections`) and alt text, with the studio's voice sample (`settings.meta.voice`) as style only, and writes them with `POST /v1/artworks/{id}/draft`, the internal action `artwork.applyDraft`, which only a call carrying the assistant key may run (never a tool, never by name). It writes a field only while it is empty or still the assistant's earlier draft (`drafted_fields`), never publishes, and records what it cost in `meta.draft` (model, tokens) for the studio's budget (D-100); stage 3 adds the cap. A draft can also be written ahead of time (`prepared`): the import's descriptions were drafted by Haiku 5.5 when the manifest was built, so they land as the assistant's drafts with no model call on the server.

### D-109 · Picture sizes, order and alt text on files · 2026-11-11 · default
`POST /v1/files/upload-url` takes `sizes` ([{ width: 480|960|1600, size }]) and `pixels`, and answers one signed link per size (`?w=`, the signature names file and width). A size must be exactly its declared bytes and really WebP (checked by its bytes), since public pages serve it; attach waits until every size has landed (409 until then). `download-url?width=` gives the owner a size. Files gain `position` (a new picture goes last; `POST /v1/files/reorder` reorders and makes the first the work's cover) and `alt_text`; `PATCH /v1/files/{id}` changes alt text, place or the studio-only lock. `GET /v1/artworks/{id}` now returns the work with its pictures (`images`), additive. A cover must be one of the studio's files. `/v1/me` gives each studio's `studioSlug`.

### D-110 · Publishing rules and the catalogue version · 2026-11-11 · default
`artwork.publish` needs a cover that is attached to the work, ready, and has its web sizes; it makes the slug from the title (accents dropped, `-2`, `-3` … if taken among the studio's undeleted works) unless one is sent or already set, keeps `publishedAt` from the first time, and clears `drafted_fields` (approving accepts the drafts, D-104). Unpublishing keeps the slug, so the address comes back if the work does. A public work's slug can be changed but not cleared. The assistant can neither publish nor unpublish in stage 1. Only an unlocked file of kind `photo` can be a public cover or appear on a public page, so a receipt or certificate attached to a work never goes public. A public work takes no new draft (its words are what the artist approved); unpublish it to redraft. A new cover drops the "drafted" mark on alt text, which belonged to the old cover. Picture sizes are stripped of hidden metadata once, at upload, and served as stored. `studios.catalogue_version` goes up in the same batch as every artwork write, every write to a work's file, and an undo of either; the public routes return it so the site can key its cache on it. Public JSON is cacheable for 60 seconds, public picture sizes for a day.

### D-111 · Stage 1's site is a small Worker and plain TypeScript · 2026-11-11 · default
`studio-site` serves the owner's area (`/studio`) as static files built with Vite, no UI framework, and forwards `/v1/*` to studio-api and `/assistant/*` to studio-assistant through service bindings, so sign-in is the studio's same-origin cookie as in the other apps. The phone makes the WebP sizes with the canvas; where Safari can't encode WebP, a WebAssembly encoder (`@jsquash/webp`) is loaded only then. The palette is read by code from the cover (≤ 6 swatches, basis points), with Studio Wall's colour words. The public pages and their framework choice (Astro proposed) are stage 2's.

### D-112 · The current site comes in through a button in the studio, from a pinned manifest · 2026-11-11 · default
The import is a page in the owner's area (`/studio/import`), not a script anyone runs: Isaac taps Import, and his browser reads each work's picture from the old site's public repo at a pinned commit, makes the sizes and palette exactly as the phone does, and creates a draft work through the same routes, with `meta.importedFrom` naming the page, slot and file. A manifest built once from the old repo (committed in the site's repo) decides what is a work, groups the same picture at other sizes or crops into one work (perceptual hash, each merge written down), and carries what the pages typed (title or number, collection, "Sold"). It is idempotent: works already imported are skipped, and one left without a cover gets its picture. Nothing is made public. Staging first; production only with Isaac's OK.

### D-113 · Public catalogue routes: one studio per slug, one error shape, colour by CIELAB · 2026-11-11 · default
`GET /v1/public/studios/{slug}/artworks|artworks/{artworkSlug}|collections|images/{fileId}/{width}.webp` need no sign-in and ignore any cookie; the studio is the path's slug only. Errors use the API's normal shape (`not_found`), the same for an unknown studio, a hidden work and a hidden picture. Answers are built field by field and carry `cache-control: public, max-age=60` and the studio's `catalogueVersion`; pictures `max-age=86400`, stripped of hidden data (D-094). The OpenAPI path ends in `{file}` (`960.webp`, parsed by hand) because a path parameter can't carry the suffix; the URL is unchanged. Colour search: a swatch with share ≥ 500 bps within ΔE76 ≤ 30 of the wanted colour (CIELAB, D65), ordered by best match then newest, over at most 2,000 works; its cursor is an offset.

### D-114 · Every photo of the current site comes in, by itself, and a deleted one stays out · 2026-11-11 · Isaac
Isaac asked to include all the photos from his current site automatically and then add or remove what he doesn't use. The import now takes every picture in the old repo (65 entries: the 40 works, plus 25 banners, process, room, show, reference and thumbnail photos as draft "site photos", status not for sale, titled by kind, e.g. "Process photo: 01 material"; a copy of a work merges into that work as before). Only five library items whose files were never in the repo can't come. It starts by itself the first time the studio opens with none of them in (once per visit, never again once a run is recorded), and it records what came in (`settings.meta.siteImport.keys`), so a photo Isaac deletes is never brought back by a later run. Still nothing is made public; production still waits for his OK. All 65 carry descriptions pre-drafted by Haiku 5.5 from the pictures (D-108).

### D-115 · "Approve all drafts" for testing · 2026-11-11 · Isaac
For the testing phase Isaac wants every imported photo on the site, approved or not, and keeps one-by-one approval for new work later. The Works screen gets **Approve all N drafts**: after a confirm, it publishes each draft one at a time through the same `artwork.publish` as the work's own button (a cover is still required; any that fail are listed). It is still the artist's tap; the assistant still can't publish (D-110). Stage 2 decides how site photos (status not for sale) show on public pages.

### D-116 · Site pages are made by the site's Worker in plain TypeScript, no framework · 2026-11-11 · Isaac (approved with the stage 2 plan)
The brief proposed Astro. The Worker exists, the pages are few, and plain templates add nothing to download or update. Pages are cached at the edge under a key that carries the studio's catalogue version, so a publish shows at once.

### D-117 · Which studio a site shows comes from the Worker's settings until stage 7 · 2026-11-11 · Isaac (approved with the stage 2 plan)
`STUDIO_SLUG` per environment. The platform record mapping an address to a studio waits for the second studio, when it is first needed.

### D-118 · Site photos are not works on the public site · 2026-11-11 · Isaac (approved with the stage 2 plan)
The 25 imported site photos show only where a page uses them (hero, process, about, rooms), never in Works. Migration 0011 adds `artworks.kind` (`work` | `site_photo`, additive; the imported ones set from their import record). The public list shows works only; a public route gives a page its site photos. Isaac picks which photo goes where on a "Site" screen, defaulting to the old site's places.

### D-119 · The site's words and contact live in the studio's settings · 2026-11-11 · Isaac (approved with the stage 2 plan)
`settings.meta.site` (`SiteProfile`: name, tagline, phone, email, hours, the pages' text, photo places), filled once from the old site by the import page, edited on the "Site" screen. `GET /v1/public/studios/{slug}` returns only that, never the rest of the settings.

### D-120 · Text, email and call are links in stage 2, not a form · 2026-11-11 · Isaac (approved with the stage 2 plan)
`sms:`, `mailto:`, `tel:` with the piece written in. Nothing goes through the platform until stage 3's lead card.

### D-121 · The first template, "Plaster", is the current site's look · 2026-11-11 · Isaac (approved with the stage 2 plan)
Palette, fonts (self-hosted), numbered index, both themes, with colours and fonts in one file so a second template is a copy.

### D-122 · The site profile's shape, and site photos show only while public · 2026-11-11 · default
`SiteProfile` (`settings.meta.site`): name, tagline, description, phone (digits, optional +), email, call hours (`HH:MM`–`HH:MM`, studio time zone = `settings.timezone`), `pages` (`home`, `commissions`, `process`, `about`; each a title, a lede and up to 30 sections of heading, plain-text body, an optional `key` and photo `place`), and `photos` (place name → up to 12 artwork ids, at most 40 places). Text is plain, never markup: the site escapes it. The template names its places (`home.hero`, `process.surface`, …); the platform only checks their spelling. `settings.update` rejects an invalid profile with each issue's path, stores it as parsed (trimmed), keeps it when a `meta` patch leaves `site` out, refuses a change to it from the assistant (like publishing, D-110), and bumps the catalogue version when it or the time zone changes (undoing a settings change bumps it too). `GET /v1/public/studios/{slug}` returns it field by field without `photos`, plus the studio's time zone, falling back to the studio's name. `GET …/site-photos[?place=]` returns each place's photos in order: only this studio's public, undeleted artworks (site photos or works; a work carries its slug), cover picture only. `GET …/artworks` takes `kind` (default `work`); one work and collections are works only. Migration 0011 marks the import's 25 site photos and bumps their version so devices sync it. A site photo shows only while it is public, like a work: the import's site step places and publishes the 25 (they were already public on the old site), and choosing a photo for a place on the Site screen publishes it.

### D-123 · The live site learns its studio at a later run; calls 9–6 Pacific · 2026-11-11 · default
Production's studio slug isn't written down anywhere and nothing but studio-api may read the database, so "Deploy production site" (new, by hand, confirm word `studio-site`) takes it as an input: Isaac's first deploy may leave it empty (public pages say "not set up yet", `/studio` works), he signs in, the import runs, and the Site screen shows the name with a Copy button; the next run (Claude may do it) sets it. The import's site step sets call hours 09:00–18:00 (D-102) and, if the time zone is still the default New York, Los Angeles (the studio phone is a Southern California number); both are on the Site screen to change.

### D-124 · The site's pages show a publish within 10 seconds; pictures are kept at the edge for a day · 2026-11-11 · default
Measured on staging with the real photos, each page spent 0.4–1 s asking studio-api for the catalogue version before its cache could answer, and every picture went through studio-api and R2. The site Worker now keeps the studio's profile (which carries the version) at the edge for 10 s, so a publish shows within 10 s rather than at once (D-116), and keeps each public picture for a day (the browser already did). A picture taken off the site can stay reachable at its address for up to a day, as it already could in a browser's cache.

### D-125 · How the visitor assistant sounds · 2026-11-11 · Isaac (stage 3 questions 4–8, 25, 26, 30, 34, 35)
Warm and brief: one or two sentences, then the pieces. It calls him "Isaac". Emoji and exclamation marks rarely; never the word "affordable". English only. Off-topic questions are turned politely back to the art; it never comments on other artists or galleries. Greeting: "I'm Isaac's studio assistant, an AI. Ask about any piece, size, colour or commission." No line it must always add.

### D-126 · What it may say about prices and terms · 2026-11-11 · Isaac (questions 9–14, 17, 18)
A piece's listed price, otherwise "price on request" (sold: hidden, "commission one like this", D-102). Commissions: "most run $2,000–$15,000, depending on size and scale"; "usually 8–12 weeks". Deposit: usually 50% up front; larger commissions and projects can be structured differently, with payments at set points (for example a quarter or a third of the way in) — Isaac's own words, wording to confirm. Shipping: flat rate for small works, a quote within two working days for large (D-102). Returns: the assistant doesn't bring them up and hands a returns question to Isaac (the stage 4 checkout's terms, D-102, are unchanged). Trade: "yes, Isaac offers trade terms; ask him". Studio visits: by appointment, through Isaac. These sentences live in the studio's settings (`settings.meta.site.assistant`, on the Site screen), not in code, so a second studio sets its own.

### D-127 · It may offer a 48-hour hold request; Isaac approves · 2026-11-11 · Isaac (question 16)
Never a discount. On an available piece it may offer to ask Isaac for a 48-hour hold. That sends Isaac a lead marked "hold request"; nothing is reserved until he approves it in the studio, which sets the piece `reserved` with a 48-hour expiry (the stage 4 hold, brought forward as an owner tap). The visitor is told it is a request.

### D-128 · General facts on materials, outdoor use, weight, hanging and care · 2026-11-11 · Isaac (question 15)
Isaac chose to give it general facts as well as each piece's record. Until he supplies them it says only what a piece's record holds and hands the rest to him. They go in the same settings as D-126; a piece's own record wins over a general fact.

### D-129 · Handing off to Isaac, and what he hears · 2026-11-11 · Isaac (questions 20–24)
When it can't answer it offers text, email and call (all three, as the site does). It takes a name and contact only if the visitor offers them. Leads reach Isaac by text and email; every day he also gets one summary of all conversations. It says "Isaac usually replies within a day."

### D-130 · Limits, budget and model · 2026-11-11 · Isaac (questions 27–29)
27 messages per visitor per day. At the studio's $10 monthly budget the chat becomes plain catalogue search plus "ask Isaac", and Isaac is told. Haiku 5.5 (D-102); move up only if stage 3's test answers aren't good enough.

### D-131 · In stage 3: made pages and saved chats; the wall view stays in stage 5 · 2026-11-11 · Isaac (questions 31–33)
"Open these as a page" and saving a chat across devices with an email (a code, no password) are built in stage 3. "On my wall" from chat waits for stage 5. Isaac picked all eleven topics in question 2 (price, size, colour, shipping, commission timeline, materials, care, hanging, payment plans, trade, seeing it in person) as common; the test set covers each. His own visitor questions (1, 3) and where to see his work (19) come later; the gate waits for them.

### D-132 · Build the visitor assistant now; the test set follows · 2026-11-12 · Isaac
"For the AI assistant, let's add it now. I will get the new questions off to you soon enough." The stage 3 plan is approved for building without waiting for his own visitor questions, the oddest one, where his work can be seen, the general facts and the deposit wording. The build writes the coverage half of the test set (the eleven topics, off-topic, other artists, injection tries) and leaves slots for his; the gate still waits for his questions. Until his general facts arrive the assistant says only what a piece's record holds (D-128); the deposit line uses his words from D-126 until he confirms them. Lead texts wait for his choice of a text-message service; email until then. He'll give design tweaks near the end, and hasn't yet tested the live site on his phone.

### D-133 · The inquiry list and the contact sheet (Isaac's request) · 2026-11-12 · Isaac (shape: default)
Isaac: an inquiry page "almost like a shopping cart" showing every piece the visitor added; Email, Text and Call open a contact sheet or page instead of leaving the site at once. Email either sends him a message through a form (the pieces, their pictures, the visitor's note and any pictures they attach) or gives the visitor a download (PDF, PNG or JPEG of the selection) to attach and send to him or to a client. Call shows the number, kept from spam bots. Taken into stage 3, because it is the same lead the assistant's "Send to Isaac" makes (D-129). Defaults: the list lives at `/inquiry`, kept in the visitor's browser as now (stage 2's "Add to inquiry") and in the lead once sent; the form creates a lead (`lead.create`, kind `inquiry`) with up to 5 attached pictures (stripped of hidden data, D-094); the download is made in the visitor's browser from the list (a one-page sheet: pictures, titles, sizes, prices or "price on request", the studio's contact), PDF by the browser's print-to-PDF and PNG/JPEG by canvas, so nothing new runs on the server; the number is never written whole in the page's HTML (assembled on tap; with scripts off, `/contact` shows it after a one-question check) and `sms:`/`tel:` links come from the same tap. The form has the visitor limits of D-130 and a hidden-field trap.

### D-134 · A visitor is a key in an HttpOnly cookie, hashed per studio · 2026-11-12 · default
The site's Worker gives each browser a random key (cookie `sv`, HttpOnly, a year) and sends it to studio-api as `x-visitor-key` on the site's own `/v1` and `/ask` calls, replacing anything the page sent. studio-api stores only its hash, salted with the studio's id, in `visitors` (migration 0012); the visitor acts as a guest (`guest:<visitor id>`, D-092) with one new permission, `site:visitor`. Nothing else identifies a visitor until they prove an email with a code ("Keep this chat", D-131); then every browser that proved the same email in that studio shares its chats. Codes use the sign-in code table and limits (D-049) under a key no sign-in can use.

### D-135 · The visitor assistant's path, and why its replies aren't streamed · 2026-11-12 · default
Site `POST /ask/chat` → `studio-assistant` `POST /assistant/visitor` (service binding; the site sets the studio slug and the visitor key) → studio-api's public visitor routes only: `turn-start` (limits, budget, the chat so far) and `turn` (the record and the cost), both refused without the assistant's key. The visitor mode never holds an owner session or an owner tool. The reply is checked before the visitor sees it (every price must be a listed price or one of the studio's own answers; cards only for real public works by slug, D-132), so it is sent whole as JSON rather than streamed; Haiku 5.5's one- or two-sentence answers make the wait short. Chat messages and usage are written directly, like sign-in sessions; leads, made pages and a proven email go through actions and the activity log.

### D-136 · The cost meter and the cap · 2026-11-12 · default
Each turn's tokens are priced in studio-api at list prices (Haiku 5.5: $0.10 in, $0.50 out, $0.01 cache read, $0.125 cache write per million tokens; an unknown model at Sonnet 5.5's) and added to `assistant_usage` per studio per UTC month, in thousandths of a cent. `turn-start` refuses a turn once the month's cost reaches the budget (`settings.meta.site.assistant.budgetCents`, default 1000 = $10, D-130); the sheet then offers plain search and the contact sheet. The turn that reaches it emails the studio once that month. Per visitor: 27 messages in 24 hours; per address: 8 a minute, 150 a day.

### D-137 · Holds ending and the daily summary run in studio-api, without a model · 2026-11-12 · default
The plan put the daily summary in `studio-assistant`. It needs the database and the mail key, which only studio-api has, and no model (counts, the questions it handed to Isaac, the leads, this month's spend), so studio-api runs it: a cron at 15:23 UTC (early morning in the US), only for studios whose site had chats or leads. An hourly cron puts a held piece back on sale when its 48 hours end (D-127) and marks the lead done. Cron triggers cost nothing extra on Workers.

### D-138 · What a lead does · 2026-11-12 · default
`lead.create` (from "Send to Isaac", the hold button, or the inquiry list's form, D-133) needs an email or a phone so Isaac can reply; takes up to 24 public works (a hold: one available work) and up to 5 pictures of 8 MB, checked by their bytes and stripped of hidden data (D-094) before they are stored; matches a client by email or the last ten phone digits, or creates one ("From the website"); and emails the studio at once (the site's email, else its owners' sign-in emails), reply-to the visitor, with the pictures attached up to 20 MB and the last ten chat messages. Limits: 6 a day per visitor, 20 per address. A filled hidden field (the trap) answers as if sent and stores nothing. Leads by text wait for Isaac's choice of a text-message service (D-132).

### D-139 · The assistant's words start as Isaac's answers, filled once by the studio app · 2026-11-12 · default
`SiteProfile.assistant` holds the greeting, three suggested questions, the reply-time line, the monthly budget, and the answers by topic (commission price and timeline, deposit, shipping, returns, trade, visits, where to see the work, materials, outdoor use, weight, hanging, care, other). Answers have no defaults in code: a topic left empty goes to Isaac. So that Isaac's site starts with his D-125/D-126 words, the studio app writes them once when the studio has no `assistant` yet (as the import fills the site's words, D-114), and the Site screen → Assistant edits them. General facts (D-128) and where to see the work (question 19) stay empty until he sends them.

### D-140 · Approve hold, decline, done · 2026-11-12 · default
On a hold request, **Approve hold** sets the piece `reserved` for 48 hours (the lead remembers until when, the piece which lead holds it); **Decline** answers it (a held piece goes back on sale if it is still held for that lead); **Done** closes any lead. Approve and decline are the artist's taps only: the assistant may never run them. A piece that stopped being available can't be held.

### D-141 · Made pages are unlisted links to works that are still public · 2026-11-12 · default
"Open these as a page" saves a title, the visitor's question and up to 24 works at `/p/{token}` (16 random bytes). The page shows only works still public when it is opened, is `noindex`, and anyone with the link can read it. 30 a day per visitor.

### D-142 · Leads by email only for now · 2026-11-12 · Isaac
Asked whether to pay for a text-message service (an account, a number at about $1–2 a month, about a cent a text) for a text per lead, Isaac chose email only for now. Every lead emails him at once and shows on the Leads screen; the daily summary lists them. Texts can be added later as a studio-api sender beside `sendMail`, with the service's key in a secret.

### D-143 · Up to $1 on the visitor assistant's tests without asking · 2026-11-12 · Isaac
"You can feel free to spend up to $1 on these tests without asking me again… just keep this moving forward." Live eval runs and staging checks that call the model may spend up to $1 in all (two runs so far: about 2 cents). Shipping to production still waits for his look on staging (the gate).

### D-144 · Stage 4 starts now: Square for cards, Venmo and Zelle by hand · 2026-11-12 · Isaac
"Yes, start building it and right now. I have a Square account and so I would probably allow manual payments to
connect to my Square account and then other payment options would include Venmo Zelle and that's probably it for
now." Card payments go through his own Square account (Square's hosted checkout page; a signed webhook sells the
piece), replacing the Stripe plan. Venmo and Zelle are shown as manual options: the piece is held 48 hours and sells
only when Isaac taps Mark paid, since neither can be confirmed automatically. Built and tested in Square's sandbox
first; production credentials only after the gate (`docs/phase-6-site.md` → Stage 4).

### D-145 · How an order sells · 2026-11-12 · Claude (spec default)
- One order is one piece. It sets the piece aside (`reserved`, `meta.order`): 30 minutes for a card (Square's page),
  48 hours by default for Venmo or Zelle. An order that ran out ends hourly, or at once when someone else tries that piece.
- Only two things sell: Square's signed webhook (a completed payment for the order's Square order) and the owner's
  Mark paid on a Venmo or Zelle order (`always_confirm`, never the assistant). Both take one path: the order paid, the
  piece sold with `meta.sale.orderId`, a sales row (card → source `square`, method `card`; by hand → source `manual`,
  method `other` with "Website order CODE (Venmo)"), the client matched by email or made, a held piece's lead closed.
- Nothing sells twice. A payment for a piece that sold another way (or is held for someone else) marks the order paid
  with a conflict, emails the studio to refund, and changes nothing else. A late payment for an expired order still
  sells if the piece is free.
- A visitor whose hold was approved can buy their own held piece; cancelling that order keeps the hold.
- Card checkout runs only for the studio named in `SQUARE_STUDIO_SLUG`, with all three Square secrets set; other
  studios see Venmo and Zelle only. A Square refund marks the order refunded; the piece stays sold for the owner.
- Online checkout is for priced pieces up to the small size (36 in longest side by default); larger or unsized pieces
  keep the inquiry and a shipping quote.

### D-146 · Shipping tiers replace D-102 item 4 · 2026-11-12 · Isaac
Four tiers on each piece (`artworks.shipping`): 1 small (≤300 sq in and ≤24 in long) ships free; 2 medium (under 576
sq in, ≤30 in long) is a flat $22; 3 large ("24×24 and up get calculated") gets a ZIP estimate; 4 is a quote
(oversize box, crated or freight). Large works are buyable online once priced. US only; elsewhere is a quote. Local
pickup stays off. Supersedes D-145's "small size only" rule.

### D-147 · R1, a medium piece ships free with another · 2026-11-12 · Isaac
The tier 2 charge is waived when the cart holds any other piece.

### D-148 · R2, the large-work offer · 2026-11-12 · Isaac
"I'll discount a large pieces shipping by 20% of the price of the add on piece. So a 500 piece reduces shipping by
100." A qualifying piece costs at least $500 and takes 20% of its own price off one large piece's shipping.

### D-149 · One qualifier per large piece, no cap · 2026-11-12 · Isaac
"No cap." The saving stops at the large piece's own shipping. Qualifiers and large pieces pair largest first. An
optional cap setting exists and is off.

### D-150 · Never guess a tier · 2026-11-12 · Claude (spec default)
A piece with no tier can't check out. Studio suggests tiers from the size and flags those near a line or without
dimensions; a suggestion counts only once Isaac accepts it.

### D-151 · One calculator, called only by studio-api · 2026-11-12 · Claude (spec default)
`shippingFor` in `packages/core` is the only code that works shipping out. Settings live in `meta.site.shipping`; the
piece's fields in `artworks.shipping`; a cart's pieces in `orders.items` (JSON; `artwork_id` keeps the first piece).
The site shows what `POST …/shipping/quote` returns and sends back the shipping it showed; a changed figure is a 409.
Square charges it as a fixed shipping fee, one line per piece.

### D-152 · Platform first, and nothing takes real money without Isaac's OK · 2026-11-12 · Isaac
The site needs the new contract, so the platform releases first (the exception D-057 lists). The live site gets the
build with checkout off; live Square keys and the first real payment wait for his yes to that step.

### D-153 · A ZIP estimate for large pieces · 2026-11-12 · Isaac
UPS Ground (bought through Pirate Ship) from 42503, 2 in of packing on every side, residential surcharge always
assumed, a 10% cushion, rounded up to the dollar. The rate grid is our own copy of UPS's published daily Ground rates
(Isaac refreshes it each January); zones from the distance between ZIP prefixes. An oversize box never gets an
estimate: it's a quote, so nobody is surprised.

### D-154 · A quoted piece becomes buyable when Isaac pins its shipping · 2026-11-12 · Claude (spec default)
For tier 4, a custom quote or a crated piece, the visitor asks; Isaac sets that piece's shipping price (and, if he
wants, a hold for that lead), and then it checks out like any other. One-off pay links wait.

### D-155 · "Art Wall" for the live camera view is AR-WALLE · 2026-11-12 · Isaac
Isaac confirmed that AR-WALLE (`yitzhach/AR-WALLE`) is the live-camera wall tool stage 5 builds on.

### D-156 · The photo-based wall tool is dm-t1 · 2026-11-12 · Isaac
Isaac: "Dm-t1 is another repo. This allows user to place art on their own wall and works on desktop." So the photo mode
of stage 5 comes from `yitzhach/dm-t1`, not `SEEWALLE` (closes D-103).

### D-157 · The wall view runs on the visitor's device · 2026-11-12 · Isaac (approved plan)
"See it on your wall" builds the AR model and sizes the wall photo in the browser. The site uploads and stores nothing;
the only request is the piece's own picture.

### D-158 · AR-WALLE's USDZ builder and dm-t1's two-point sizing are copied into the site · 2026-11-12 · Claude (spec default)
Neither tool is a package. `public/site/wall-core.js` carries both, pinned by the site's tests (size within 2% on test
photos; the model's front is the record's size in meters within 0.1%; ZIP stored and 64-byte aligned).

### D-159 · No depth on the record shows 1.5 in deep in AR; pinch stays locked · 2026-11-12 · Claude (spec default)
`#allowsContentScaling=0`, so the size can't drift. Sizes in cm are converted.

### D-160 · Corners, lighting, several pieces and Android live AR wait · 2026-11-12 · Isaac (approved plan)
None is needed for true size on a wall, and each adds code a buyer downloads. The photo way covers Android and desktop.

### D-161 · Link the full dm-t1 wall tool from the site, works passed to it · 2026-11-12 · Isaac's idea, proposed
dm-t1 reads a catalogue feed and a config in its address and posts keep / inquire / export back in embed mode. A public
feed of the studio's works in its shape plus a link would do it; its picture comes back into the inquiry. Waits for
where dm-t1 is hosted and Isaac's OK; not part of stage 5's gate.

### D-162 · The Square test purchase moves to a later phase · 2026-11-12 · Isaac
"Let's push the test with Square to another phase. I'm not quite ready for that yet, but otherwise continue." Stage 4's
gate (Square sandbox keys, a sandbox purchase on staging, then production keys) waits for a later phase. Checkout stays
off on the live site; no card payment is taken anywhere until then. Stage 6 goes ahead and records collectors and
their works without Square (added by Isaac in Studio, or from Venmo/Zelle orders he marks paid).

### D-163 · A collector's page is a private link, no password · 2026-11-12 · Isaac (approved plan)
`/c/{token}` on the studio's site, unguessable and unlisted. Isaac can make a new link (the old one stops at once) or
stop it. The token is kept as written, like a made page's (`visitor_pages`), so Studio can show "Copy their link"
again; the plan's `token_hash` is dropped for that reason. A browser that opens the page sees first look while the link
is live. A collector who follows with the same email shows as following in Studio; their page is still the link.

### D-164 · Who owns a work stays on the artwork · 2026-11-12 · Isaac (approved plan)
`artworks.meta.sale.clientId`, as `artwork.mark_sold` and Mark paid already set it. New `artwork.set_owner`: a sold
work gets its owner (or none); an unsold one is marked sold to them (bumps the catalogue); a reserved one (mid-order)
is refused with 409.

### D-165 · First look is a date on the work · 2026-11-12 · Isaac (approved plan)
`artworks.public_from` (migration 0015). Every public query hides a work until then (`live()`); collector and follower
pages, and browsers that opened one, see it, and only those browsers can hold or buy it. Default length 7 days
(`site.collectors.firstLookDays`). An hourly job moves the catalogue on when a first look ends, so cached pages show
it. The first-look email is Isaac's tap (`POST /v1/first-look/announce`); nothing sends on its own.

### D-166 · Certificate numbers are made from the record · 2026-11-12 · Claude (simpler than the plan)
`{studio initials}-{year}-{last 6 of the work's id}`, e.g. `IAA-2026-7Q2K9D`. Worked out from the record each time, so
it never changes and needs no storage, unlike the plan's `meta.certificate`. The certificate is a printable page; no
PDF is stored.

### D-167 · Outside production, collector and follower emails go to the studio's own inbox · 2026-11-12 · Isaac (approved plan)
Invites, first-look emails and follow codes on staging or dev go to the studio's inbox, subject starting `TEST:` and a
first line naming who would get it. On staging the first-look email goes out once (one copy is enough to see it).

### D-168 · Commissions get their own table · 2026-11-12 · Isaac (approved plan)
`commissions` (migration 0015): title, size, price, stage on the five-stage line (surface, layering, color, erosion,
finished), status, a note per stage, due date. The collector's page shows the stage and notes, never the price.
Stage photos, a deposit order and an email on a stage change wait for a later card; none is in the gate.


### D-169 · Stage 6 ships platform first, then the site · 2026-11-12 · Isaac ("Yes. Make that live too")
The site's collector pages and Studio screen need routes the platform doesn't have yet, so this pair takes the
SHIPPING.md exception: the platform merges first (migration 0015, additive; works without `public_from` behave as
before), then the site. Isaac's look on staging is replaced by the staging smoke: he asked to stop testing each step
himself ("I need to rely on you to make high level improvements and keep this moving forward"). From here Claude
checks each stage on staging itself and asks him only for what needs his yes.
Isaac, same day: "the live site is still only a testing site until I move it over and attach it to my actual URL",
so until his own domain points at `studio-site`, Claude ships stages live without asking first. Still his: secrets,
spending money, deleting data or Workers, a new Worker's first deploy, and the domain move itself.

### D-170 · Stage 7 (second studio) on hold; Isaac tests everything first · 2026-11-12 · Isaac
"No need to build that out just yet. Let's put in the notes to hold on that. I will fully test this first." Stage 7
is not started until he says so. He tests stages 1–6 on the live test address (`docs/TESTING.md`), then a final pass
in Claude Code works from what he found. The Square card test stays deferred (D-162).

### D-171 · The assistant's voice is the browser's own, on a tap; no mic button · 2026-11-13 · Isaac ("voice is in"; asked for Claude's pick)
Each assistant answer in the Ask sheet has a **Listen** button that reads it with the browser's speech synthesis: no
cost, no account, no key, nothing new sent anywhere. Only on a tap (never by itself), one answer at a time. No mic
button: every phone keyboard already dictates, and browser speech recognition is unreliable on iPhone. Later, if he
wants them (v2.1): a paid natural voice (an account, a key and a spending OK are his) and short recordings of Isaac
himself on a piece page.

### D-172 · Every public page's footer names the deploy · 2026-11-13 · Isaac
"So I know which update I'm looking at." `Version 2026-11-13 06:32 PST · 8ad56c05`: the Worker version's upload time
in the studio's time zone and the first eight characters of its id (what Cloudflare's Deployments list shows), from the
`version_metadata` binding `studio-site` already had. The line can be hidden when his own domain is attached, if he
wants. Studio (`/studio`) doesn't show it: any public page's footer does.

### D-173 · What goes in before the domain move, and what waits for v2.1 · 2026-11-13 · Isaac (brainstorm)
**Before the move** (plan: `docs/phase-6-site.md` → "Final pass"): fixes from his test; a page for designers and
architects; a public questions page from the assistant's answers; each piece's colours in words; visitor numbers;
AI crawlers welcomed (robots.txt, `llms.txt`, the Cloudflare setting on his domain); privacy and terms pages; error
alerts; then the security review of stages 3–6. Voice (D-171) is done. His: the 22 visitor questions (D-132).
**v2.1, not now:** other artists (stage 7, D-170), style as a short list of dials (template, accent, font pairing,
home layout) that the Studio assistant may also turn, always as a preview he publishes, never as code; importing any
artist's old site; an artist record page (CV, press, links); "match my room"; shortlists for designers; a weekly note
of what visitors asked for and didn't find; a "where to see my work" page from the Show Tracker.

### D-174 · The final pass runs on Opus 5.5: medium by default, high where a mistake costs · 2026-11-13 · Isaac
Medium effort: pages, wording, small fixes and their tests. High effort: the security review, anything that touches
checkout, orders or holds, tokens and codes, tenancy, a migration, a new public route that writes, or a contract
between the two repos. The handoff groups the work into sessions by that rule.

### D-175 · Three more site pages, each public only once saved · 2026-11-13 · Claude (cards C and F; the plan's default)
The site's page keys gain `trade`, `privacy` and `terms`. Like the care notes, each starts as a draft in Site → Pages
and reaches the public site, its footer and its sitemap only when Isaac saves it. One platform change for both cards,
so card F needs no second contract change.

### D-176 · The artist's links, and AI search welcomed by name · 2026-11-13 · Claude (card E; the plan's default)
The site profile gains `links`, up to 12 labelled https links (Instagram, galleries, press), public in the studio's
profile and used as About's `Person` `sameAs` and in `llms.txt`. Plain http and other schemes are refused. The
site's `robots.txt` names the search and answer crawlers OpenAI, Anthropic, Perplexity, Google, Apple and Microsoft
document (their own pages, read 2026-11-13) with the same rules as everyone else. `llms.txt` is built from the
public profile only: no phone, the email only because the site already shows it.

### D-177 · Visitor numbers are counts per day, nothing about a person · 2026-11-13 · Claude (card G; the plan's default)
One new table, `site_counts` (studio, UTC day, kind, piece, n), holds what no other table records: a piece page
viewed, Ask opened, the wall tool opened, a piece added to an inquiry. Questions asked, leads sent and orders started
are counted from their own tables, so nothing is written twice. The public route `POST /public/studios/{slug}/counts`
takes a kind and a piece's slug, counts only public pieces and always answers 204; it reads no cookie and keeps no
IP. Its limit is a cap of 2,000 per row per day: a script can't run a number past it, and as only public pieces get
rows it can't fill the table. The site Worker leaves bots out by user agent. The studio reads its numbers at
`GET /site/counts?days=N` (1 to 90; owner and staff).

### D-178 · Errors reach the studio once a day, as counts · 2026-11-13 · Claude (card H; the plan's default)
Workers Logs are on in studio-api, studio-assistant and studio-site (every request kept by Cloudflare for a few days,
within the plan's included allowance at this traffic). studio-api counts failures in `error_counts` (studio, UTC day,
kind): its own 500s, a failed Square webhook apart from them, and a visitor answer the assistant couldn't give, which
the assistant reports with its key. Once a day the daily job emails yesterday's counts to the studio's inbox (the
same address as its other studio emails), at most once (`error_alerts`), and marked TEST outside production (D-167).
A failure that can't be tied to a studio goes to the platform's `OWNER_EMAILS`. No content of the failure is kept or
sent: the details stay in the logs.

### D-179 · The public email codes are limited per sender and per studio; address hashes are keyed · 2026-11-13 · Claude (card S)
The follow and keep-this-chat forms already allowed 5 codes an hour per email address (D-049), but nothing limited
how many addresses one sender could try, so a script could make the site email strangers in bulk from the studio's
domain. Now one sender (a keyed hash of their internet address, in `code_sends`, migration 0018) gets 6 codes an hour
across both forms, and a studio's site 60 an hour in all; past either, a plain "try again in an hour". The address
hash kept with questions, leads and code sends is now keyed with the server's `SIGNING_KEY`, so it can't be matched
back to an address by trying them all. Rows written before this keep the old unkeyed hash; the limits that read it
start fresh once.

### D-180 · The public site's look is "Gallery wall, lighter" · 2026-11-16 · Isaac (chose it from three trials)
The template moves from uniform grids to a gallery wall: a full-width hero with up to five cross-fading photos, works
at their true shape on an uneven column wall, edge-to-edge object rows, rooms sized by shape, and dark bands into a
dark footer. Words, section order, routes and data calls are unchanged. The palette and the four self-hosted fonts of
D-121 are unchanged. The design system (colour tokens, one type scale, one spacing set, motion, the Forbidden list)
now lives in `IA-ART-SITE-REPO/docs/DESIGN.md`; it covers the template, not yet `ask.css`, `wall.css` or
`collector.css`. The template's stylesheet limit goes from 12 KB to 16 KB.

### D-181 · Search and AI readiness: one artist in the data, one address for search · 2026-11-24 · Claude (Isaac asked for SEO and AI search; the plan's default)
Every public page carries one `WebSite` and one `Person` (the artist, `@id` `{origin}/#artist`); pieces, About
(`ProfilePage`), Commissions (`Service`) and show pages point at that `@id` instead of describing the artist again.
`Person` rather than `Organization`: the studio is one artist. Listed pages get a `BreadcrumbList`, the sitemap lists
each piece's pictures, and `/llms-full.txt` holds every public page's words and every public piece in one file,
from public fields only (never the phone). No words are invented: where a piece has no medium or year, the data
leaves it out. The site Worker gains `SITE_ORIGIN` (input `site_origin` of "Deploy production site"): once the domain
moves, canonical links and data name it and every other host answers `x-robots-tag: noindex`, so search engines
keep one copy. Cloudflare's bot settings on the domain stay Isaac's.

### D-182 · Each show can have its own page on the studio's site · 2026-11-24 · Isaac asked; Claude built it
Isaac asked for a Shows place on the site, so people who saw him at a fair can find what he showed, and so a search
for the show finds him. A show's page (published or not, its address, a few words and its booth photos) is kept in the
show's `meta.publicPage`, not in new columns, so no migration: only `show.set_page` writes it (risk confirm, the
assistant never), and show updates and Show Tracker sync keep whatever is stored. The address defaults to the name and
the year (`red-dot-miami-2026`) and is unique within the studio. Booth photos are site photos (artworks of kind
`site_photo`), so the image pipeline and the public checks are the ones the site already uses. The works shown are the
show's `show_artworks`, the same list the Show Tracker keeps; only public, live works appear. Two public routes,
`/v1/public/studios/{slug}/show-pages` and `/show-pages/{showSlug}`, answer published shows that aren't cancelled,
with no fee, notes or sale price. Any write to a show or its works bumps `catalogue_version`, so the site's cache
turns over. On the site: `/shows` (coming up, then past), `/shows/{slug}` with an `ExhibitionEvent`, a Shows link in
the menu only once a page is published, and sitemap and llms.txt entries. Later, not now: the show chat app's booth and
piece photos can be brought in as site photos on a show, by a one-way import; the two stay uncoupled.

### D-183 · The assistant's FAQ: four more topics and private notes · 2026-12-01 · Isaac asked (Art-Talk-Back#69); Claude built it
Isaac's FAQ (the doc "Isaac's art FAQ (draft)", from his Dec 1 interview) has public answers and notes "not for the chat
to say". Public answers stay the studio's saved answers, with four new topics (`about`, `framing`, `samples`,
`homeShowings`); additive, so saved studios stay valid. The notes go in a new `assistant.guidance` text (8,000
characters): saved with the site settings, shown only in Studio, and sent by `GET …/assistant` only when
studio-assistant asks with its key (then `no-store`). The visitor prompt follows them and never quotes them. Rules any
artist would want went into the frozen prompt: no percentage or discount ever confirmed to the trade, no haggling over
a budget, a sold piece is offered as a commission and never "a copy", under-promise reply times, never say a piece will
rise in value, never promise anything planned. The words themselves are Isaac's to save: Studio → Site → Assistant
gets a "Fill in from my FAQ draft" button that fills the form for him to read and save (IA-ART-SITE-REPO). Four replay
eval cases were added unrecorded (trade 10%, 10% over budget, a sold piece, reply time); recording them is one live
eval run, which spends a few cents and is Isaac's to start.

### D-184 · Collector circle, first slice: joining, choices, previews in progress, the private thank-you record · 2026-12-01 · Isaac asked (Art-Talk-Back#70); Claude built it
The circle rides on the existing follow (email code, one-click leave, first look), so no migration: a member is a
follower with `meta.circle` (name, optional mobile, optional city only, the perks they ticked, where they joined, when).
`POST …/follow/verify` takes an optional `circle`; perks are only what was sent, so nothing is on by default. A member
changes their choices on their own page (`POST …/followers/{token}/perks`). First look can mark a work "in progress"
(`inProgress` on `POST /artworks/{id}/first-look`), shown to followers and collectors. The collector thank-you (Isaac's
Dec 1 answers: prices stay the same for everyone, perks and benefits only, no dollar value, never a discount, a one-year
term that grows with multi-year commitment, by invitation) is a private record per member in Studio: term dates and a
list of commitments, salons hosted, thank-yous given and notes (`circle.record`, owner only, never the assistant).
Nothing is calculated or promised from it, it holds no money, and it is never on the member's page. Still to come,
each its own slice: one login across the site and Show Chat (a one-time code handoff), the show schedule sent before
it goes public, the backstage feed, guest passes, the private group chat, hand-picked artists.

### D-185 · Ping the artist now, from "Ask about this piece" · 2026-12-01 · Isaac asked (Art-Talk-Back#71); Claude built it
An urgent question is a lead with `urgent: true`: it is saved and emailed like every lead (Isaac: every ping also goes
to email, no matter what), and then pushed to his phone through Show Chat. Show Chat makes a private link for an artist
(`POST /api/show/CODE/ping-key`, stored hashed, can be turned off); the artist pastes it into Studio as
`site.ping.showChatUrl`, with the hours he answers (default 9 AM to 9 PM, America/New_York). Outside those hours, or
past 2 pings per visitor or 20 per studio a day, the ping is refused and the visitor is offered the normal message.
The visitor is never promised a reply time. studio-api turns on `global_fetch_strictly_public` so it can reach Show
Chat on the same workers.dev account (error 1042 otherwise). Texts are a later idea and need Isaac's yes before any paid
text service.

### D-186 · The assistant reads PDFs as well as pictures; no app reads Zapplication pages · 2026-12-20 · Isaac asked (Show Ledger, open to other artists); Claude built it
An artist can add up to 3 files to a message: JPEG, PNG, WebP or GIF pictures (each under 2,000,000 base64 characters,
as before) and now PDFs (each under 6,000,000, about 4 MB). A PDF goes to the model as a document; like pictures, files
aren't kept, and the thread keeps only a note. The tracker re-encodes every picture as a JPEG in the browser, so an
iPhone HEIC photo works wherever the browser can open it; where it can't, the artist is asked for a screenshot. With
a screenshot, photo or PDF of their shows, the show-tracker assistant reads every row, updates a show already in the
ledger and otherwise proposes a new one, each on a confirm card. Zapplication's General Terms (Creative West, 6(c))
forbid reaching the service "through any automated means", so a bare link is never fetched: the tracker and the
assistant ask for a screenshot, a PDF or the page's copied text instead. Reading many show websites from links is a
separate idea (the tracker's watch-and-feed plan, W-1 to W-6) and waits on Isaac's yes.

### D-187 · The assistant opens a link the artist gives it, except on sites whose terms forbid it · 2026-12-21 · Isaac asked (Show Ledger for other artists); Claude built it
Isaac asked for the assistant to "go to websites that the user points at" and add the shows on them. D-186 had it ask for a
screenshot instead of opening any link. Now the assistant gets `read_web_page` (in the assistant Worker, every app, no
studio-api change): it opens one link with the Worker's own `fetch` and hands the model the page as data — title,
description, any schema.org event the page publishes (often the cleanest dates and place), its words with the layout
as line breaks (the `<main>` part first when the page marks one), and its links, useful ones first; a PDF goes to the
model as a document and a picture as a picture, in the tool result. It is the artist's own visit made for them, not a
crawler: only a link the artist wrote somewhere in the conversation, or one listed on a page read this turn (so it can
open the prospectus or "Apply" page), can be opened; at most four a turn; five redirects, each checked; 12 seconds;
2.5 MB of page, 4.4 MB of PDF, and 30,000 characters of text to the model. Never opened: anything but http(s) on the
usual ports, a bare IP address, a name that only means something inside a network (`localhost`, `.local`, …), a link
with a password in it, and the application and listing sites whose terms forbid automated access, as quoted in the
tracker's audit (`docs/audit-2026-11.md`, read 2026-11-13) — Zapplication (D-186) and CaFÉ (Creative West), Juried
Art Services, Eventeny and FestivalNet. A show's own website is the source the tracker's plan builds on (its P-3). For those, and for a page that refuses, needs a sign-in or builds itself with JavaScript, the model is told why
and asks for a screenshot, a PDF or the copied text, as before. It says who it is in its user agent and doesn't pretend
to be a browser, so a site that turns robots away (artcall.org did, 2026-12-21) gets the same answer. The stored thread
keeps a note per page read (`PAGE_NOTE`), never the page, as for pictures (D-071); a later turn can read the link again.
The panel gets a `web` event per page (address, title, or why not). The show-tracker guide: a link is worked like a
screenshot (search, then update or propose), the link goes in `meta.url` and a stated deadline in `meta.applyBy`.
Rejected: Anthropic's server-side web fetch tool — it would work, but a per-site block list, the links-only rule and the
thread note are ours to keep, and it needs no extra account setting. Reading many show sites on a schedule is still the
separate watch-and-feed plan (W-1 to W-6), waiting on Isaac.

### D-188 · The Show Tracker opens a pasted link itself, with the assistant's own rules · 2026-12-23 · Isaac asked (a tool any artist can use); Claude built it
Reading a link needed the assistant, so it needed an invited account. The tracker's "Add a show" now reads one for anyone:
its own Worker answers `POST /page` with that page's words, its published event facts and its links, and the browser
does the rest; no model is called and nothing is stored. The opening is `readPage` from `workers/assistant/src/web.ts`,
bundled as one module (`pnpm --filter @studio/sdk bundle:page-reader`) and vendored there as `page-reader.js`, so the
list of sites never opened, the private-address rules and the caps stay in one place; CI checks the copy when the app
has one. The route is same-origin only and limited per visitor (12 a minute). `readPage` now also returns `words`,
`events` and `thin` for a reader that isn't a model; what the assistant sees is unchanged.
Rejected: a public route on `studio-assistant` (it holds the model key and has no public address on purpose), and a
second copy of the rules written by hand in the tracker.
The show-tracker guide also stops losing three things a page states: the state (`meta.state`, it was left inside the
city), the jury fee (`meta.juryFeeCents`, it was dropped) and a waitlisted application (`meta.trackerStatus`).
