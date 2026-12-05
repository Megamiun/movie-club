# movie-club

A web app replacing Google Sheets for a weekly movie club. Supports multiple independent **Clubs** (isolated friend
groups), each with their own members, schedule, and history.

## Tech Stack

| Layer          | Choice                                                              |
|----------------|---------------------------------------------------------------------|
| Frontend       | Vite + React + TypeScript (SPA, JSON REST API, no SSR)              |
| Backend        | Ktor (Kotlin)                                                       |
| Database       | PostgreSQL + Exposed ORM                                            |
| Auth           | Email/password (Argon2id) + JWT (30-day, sliding renewal) + invite-token registration |
| Movie metadata | TMDB API (lookup by IMDB `tt` ID via `/find` endpoint)              |
| Poster storage | AWS S3 (MinIO for local dev)                                        |

## Coding Conventions

Mechanical/formatting rules (indentation, import order, trailing commas, line length) belong in `.editorconfig` — ktlint
enforces those automatically. This section is for conventions ktlint can't check.

- **Don't use `?.let { }` as a null check.** If the block is just conditionally executing code (not producing a value
  you need as an expression), use `if (x != null) { ... }` instead. Reserve `?.let` for chains that actually
  transform/map the non-null value into a result.
- **Import enum constants directly and reference them unqualified**, e.g.
  `import br.com.gabryel.movieclub.db.RatingScaleType.QUALITY` then use `QUALITY`, rather than writing
  `RatingScaleType.QUALITY` inline — unless that name would conflict with another imported symbol in the same file, in
  which case fall back to the qualified form.
- **Don't parse a string into an enum with `Enum.valueOf(...)`.** It throws on a bad match, so parsing untrusted input
  means wrapping it in `runCatching` just to swallow the exception. Use `Enum.entries.find { it.name == input }`
  instead — it returns `null` on no match, no exception involved.
- **Don't declare an extension function on a class in the same file as that class, unless it's private/file-local or
  genuinely doesn't fit as a member.** If you own the class, can already touch its body, and the function is meant to be
  part of its public surface, an extension function buys nothing over a member function — make it a member instead.
  Extension functions stay fine for: types declared elsewhere (stdlib types, another module's classes, the same type
  from a different file), functions only ever called within that same file, and cases where membership genuinely doesn't
  fit (e.g. it would pull an unwanted dependency into the class itself).
- **Give every nullable parameter a `= null` default** — in data class constructors (rows/DTOs) and in function/method
  signatures alike, including the trailing parameter and regardless of whether the value is semantically "expected to be
  missing" or an explicit "clear this" null. This applies everywhere except `@Serializable` request/response DTOs in
  `routing/`, where a missing default changes wire behavior (whether the field can be omitted from JSON) rather than
  just caller convenience. For interface methods implemented elsewhere (e.g. `db.repositories` interfaces backed by
  `db.repositories.exposed` classes), put the default only on the interface — Kotlin forbids an `override fun` from
  redeclaring a default. Don't pass an explicit `null` at a call site for a parameter that already defaults to `null`;
  drop the argument, switching to named arguments for whatever comes after it if needed to keep the call unambiguous.

## Backend Architecture

- Each domain's repository is split across three packages: `db.repositories` holds the interface only,
  `db.repositories.dto` holds its data classes (`*Row`/`*Dto`), `db.repositories.exposed` holds the `Exposed*Repository`
  implementation. Chosen specifically so the interface keeps its original package — most service/route callers only ever
  reference the interface and DTOs, so this split needed near-zero import churn versus moving everything.
- Repository integration tests use Testcontainers (`org.testcontainers:postgresql`, pinned to 1.21.4 — the `postgresql`
  artifact isn't published for the 2.x line), one fresh Postgres container per test class via
  `companion object { init { TestDatabase.startFresh() } }`. The companion-object `init` block runs exactly once per
  class regardless of JUnit4 creating a new test instance per `@Test` method. This relies on Gradle running tests
  sequentially (the default): Exposed's no-arg `transaction {}` uses one process-wide "current" database, so parallel
  test classes would race on it.
- Repositories never depend on other repositories, even across domains that reference each other (e.g. Movie and
  MediaItem). Cross-entity orchestration — creating a MediaItem alongside a Movie catalog row, then linking them —
  happens in the service layer, which already composes multiple repositories plus TmdbClient/OmdbClient. Keeps each
  repository a simple, independently testable mapping onto its own table(s).
- Reading a meeting's picks goes through one batched path, `MeetingService.loadPicks(meetings)`, shared by
  `listMeetings` (a whole club) and `getMeeting` (a list of one) — not a per-meeting loop. It composes batched
  `inList` lookups (`MovieRepository.listByMeetings`/`listReviewsByMovies`, `EpisodeRepository.listByMeetings`/
  `listReviewsByEpisodes`/`findSeriesImdbIds`, `SeriesRepository.findByClubAndImdbIds`), each short-circuiting on an
  empty input list before touching Exposed at all, so `GET /clubs/{clubId}/meetings` costs a fixed ~6 queries
  regardless of club history instead of the old `O(meetings + movies + episodes×3)`. This matters more than the
  usual N+1 does here because the endpoint is hit on every page load *and* every 5s poll tick (see the meetings
  table's polling under RatingScale below). The regression this shape risks — a pick surfacing under the wrong
  meeting once the fetch spans several at once — has its own `MeetingServiceTest` case.
- `backend/build.gradle.kts`'s `run` task loads the repo-root `.env` itself (parsed as plain `KEY=VALUE` lines,
  comments/blanks skipped) and sets it as the `JavaExec`'s environment, rather than requiring
  `set -a && source .env && set +a` before every invocation — the app reads config via `System.getenv()` and never
  parses `.env` on its own, so those variables have to land in the environment somehow before `run` starts. A
  no-op when `.env` doesn't exist (Docker Compose/CI set real env vars directly), so this doesn't affect those.
- `TmdbClient`'s ktor `HttpClient` sets `expectSuccess = true` plus an `HttpResponseValidator` that turns any non-2xx
  response into `UpstreamServiceException` (mapped to `502 Bad Gateway`, kept distinct from the app's own
  `UnauthorizedException` since a TMDB-side 401 means the server's own API key is misconfigured, not that the
  calling member needs to log in) — without it, ktor decodes an error body as if it succeeded, and most TMDB response
  DTOs default missing fields to null/empty for legitimate "found nothing" cases, so a real failure (bad key, rate
  limit) would otherwise silently look identical to a not-found. `OmdbClient` deliberately does the opposite —
  every call is wrapped in `runCatching { }.getOrNull()`, since an IMDB rating is optional and must never block a
  movie/series add.
- `GET /metrics` (`plugins/Metrics.kt`, wired alongside `/health` in `Routing.kt`) exposes Prometheus-format
  request metrics via Ktor's `MicrometerMetrics` plugin + a `PrometheusMeterRegistry` — per-route request count,
  status code, and response-time percentiles, plus JVM/process metrics, entirely from the plugin/registry with no
  app code computing any of it. Deliberately unauthenticated like `/health`, since there's no monitoring stack
  routing auth through yet and this isn't user data. Scraped by a self-hosted Prometheus + Grafana, both running
  as extra containers on the same EC2 instance rather than a managed service (CloudWatch's own custom-metrics
  pricing is per unique time series/month — this app's route×status×JVM cardinality would run real recurring
  cost for what's a hobby project's observability; self-hosting on spare capacity on a box already being paid for
  is free) — see `infra/README.md`'s Metrics section for the subdomain, credentials, and live-sync mechanism.
- `kotlin.time.Instant` and `kotlinx.datetime.Instant` are not interchangeable in this project's dependency
  versions — repository interfaces (e.g. `MovieRepository.findRefreshCandidates`'s `staleBefore: Instant` param)
  standardize on `kotlin.time.Instant`. Use `kotlin.time.Clock` for `now()`, reaching for `kotlinx.datetime`'s
  `toLocalDateTime(TimeZone)` extension only to derive a `LocalDate` (it does accept the stdlib `Instant` in this
  version) — mixing in `kotlinx.datetime.Clock` elsewhere causes a type mismatch.

## Domain Model

### Club

- Isolated group with N members, each with a role (≥1 admin)
- Has a rotation order (ordered member list, used only at schedule generation time)
- Has two configurable rating scales: **quality** and **sentiment**
- Default quality scale: Excepcional!, Muito bom, Bom, Regular, Ruim, Horrível
- Default sentiment scale: Adorei, Gostei!, Ambivalente, Indiferente, Desgostei, Detestei
- Has `preferred_languages` (ordered ISO 639-1 codes, ranked) and `ignored_languages` (unordered) — used to resolve a
  display title for any Movie/Series pick that's left at the default `ORIGINAL` preference (see Movie below); both
  default to empty, admin-only to edit (`PATCH /clubs/{clubId}/language-preferences`). `LanguagePreferencesSection`
  sends this PATCH immediately after every add/remove/reorder (no batching "Save" button) — same immediate-call,
  revert-local-state-on-error pattern already used by the member-color editor, applied here via a shared `persist`
  helper since one PATCH always carries both lists together
  - An entry may be a bare language ("pt") or region-qualified ("pt-BR" vs "pt-PT") — `resolveTitle`
    (`frontend/src/utils/title.ts`) matches a bare entry against any region of that language, a region-qualified one
    against that specific `Translation.countryCode`. The add-language input (both lists share one
    `LanguageCodeAutocomplete`) suggests from a static ISO 639-1 code list and validates on submit via
    `frontend/src/utils/language.ts`'s `isValidLanguageCode`/`languageName` (built on `Intl.DisplayNames`, same
    approach `utils/country.ts` already used for country names) — an unrecognized code shows an inline error
    instead of silently doing nothing, and never reaches `persist`
  - `persist`'s two `setState` calls (one per list) are wrapped in `flushSync` (`react-dom`) — found and fixed
    live during this feature's own testing: without it, nothing guaranteed the updater callbacks that compute
    `nextPreferred`/`nextIgnored` actually ran before those variables were read a few lines later to build the PATCH
    body, and in practice they didn't, so *every* add/remove/reorder was silently sending `[]`/`[]` and wiping both
    lists. `RotationSection.move` (below) has the same closure-capture shape for the same stated reason and was
    hardened with `flushSync` too, even though it wasn't independently observed to fail — same risk, once the first
    instance turned out to be real rather than just a defensive comment

### Member

- Authenticates via email/password; accounts created only through invite tokens
- Belongs to one or more Clubs with a role
- Has a personal **Watchlist** per Club (visible to all club members)
- Has a `color` (hex string) per club membership — on `club_members`, not on Member itself, since it's a per-club
  identity, not a global one (deliberately mirrors rating options' own per-club `color`). Auto-assigned from an
  8-color palette by rotation order when a member joins (`ClubService.MEMBER_COLOR_PALETTE`), then freely editable
  after that — self-service by the member themselves, or by any club admin (`PATCH
  /clubs/{clubId}/members/{memberId}/color`). Used for the meetings table's chosen-by column (`MemberBadge`, a
  colored initials avatar) instead of the plain member name
- Has `is_site_admin` (default false) — a member-level flag, unlike every other role/permission in this app, which
  is scoped per-club (`club_members.role`). No self-service way to grant it exists yet (no UI, no endpoint) — it's
  bootstrapped onto whichever account has the earliest `created_at` by a migration (V23), on the assumption that's
  the operator who originally stood up the instance. `AdminService.requireSiteAdmin` gates the `/admin/*` routes;
  every other `*Service` in this codebase scopes access by club membership/role instead, so this is the one
  deliberate exception
- **Site Admin** panel (`/admin`, `AdminPage`, site-admin members only — the nav link itself is hidden for everyone
  else, though the backend is the actual enforcement, not the hidden link): lists every registered user, and every
  `MediaItem` site-wide (movies + series pulled from every club at once) — read-only for now, no user/content
  management actions. Reuses the existing `MediaItem` "universal handle" table wholesale (`MediaItemRepository.listAll`)
  rather than separately unioning the `Movies`/`Series` catalog tables, since MediaItem already dedupes both types
  into one row per TMDB item
- Has an optional `photo_s3_key` — global (on `members` itself), unlike `color`, since a photo is identity, not
  club-specific styling; there's no "which club's admin" to extend edit rights to the way color has, so upload is
  self-service only (`MemberService.uploadPhoto`, `POST /members/{memberId}/photo`, multipart, one file field,
  `memberId == actingMemberId` or 403). Validates content-type (jpeg/png/webp) and a 5MB cap before handing off to
  `S3StorageClient` (`service/storage/`) — the first real use of the S3 upload this app's schema has had unused
  columns for since `poster_s3_key` above (Movie/Series posters still never touch S3, served straight from TMDB's
  CDN). Stored key is `member-photos/{memberId}/{random}`; `photoUrl` is resolved from it at read time
  (`MemberService.photoUrl`, threaded through `MemberResponse`/`ClubMemberResponse`/`MemberSummaryResponse`) via
  `S3StorageClient.publicUrlFor` rather than stored directly, so the bucket/CDN domain can change independently
  of stored data. `S3StorageClient` lazily creates its bucket and sets a public-read bucket policy on first use
  (needs to load directly in an `<img src>`) — a real deployment with S3's modern "Block Public Access" default
  enabled will reject that policy call, a deliberate account-level guard this app doesn't try to work around;
  only matters once real AWS credentials are actually configured, which they aren't yet (blank in `.env.example`)
  - Local dev needed something to actually upload to (no real AWS creds, and posters never having used S3 meant
    nothing to reuse) — `docker-compose.yml`'s `minio` service (`docker compose up -d minio`) runs a local
    S3-compatible store; `S3StorageClient`'s `endpointUrl` param (env `S3_ENDPOINT_URL`) switches it to
    path-style addressing for this (MinIO has no per-bucket subdomain the way real S3 does), and `publicBaseUrl`
    (env `S3_PUBLIC_BASE_URL`) overrides the browser-facing URL shape to match (`base/bucket/key` instead of
    `bucket.s3.region.amazonaws.com/key`). Both blank/unset for a real deployment
  - Frontend: whether a photo actually *replaces* `MemberBadge`'s colored initials is a personal toggle
    (`MemberPhotoContext`, `localStorage`-persisted, same pattern as `RatingDisplayContext`), not automatic —
    defaults off, since initials render uniformly everywhere already while photos are opt-in per member, and
    defaulting "on" would look inconsistent (some cells photo, some initials) before every member has one. `Avatar`
    only needs `src` set conditionally on that toggle; a broken/missing URL falls back to the existing
    initials automatically (MUI's own `<img>`-error fallback within `Avatar`, no extra code needed for that part).
    Uploading happens by clicking the viewer's own avatar in the nav bar (`AppLayout`'s `OwnPhotoUploader`) — no
    separate profile page exists yet, and a photo is the only account fact that's ever user-editable there

### Meeting

- An event with a date
- Optional `assigned_member` (whose round-robin slot it is; null if shared/merged)
- Owns movies and series episodes
- Meetings can be merged (move movies, delete empty one), postponed (change date), or split

### MediaItem

- Universal handle for anything sourced from TMDB — `type` (MOVIE|SERIES|EPISODE), deduplicated by `imdb_id`, plus
  `tmdb_id`, `title`, `year`, `poster_url` (an external TMDB CDN URL string, unrelated to Movie/Series' own
  long-unused `poster_s3_key`), and IMDB rating. `MetadataRefreshJob`'s staleness check (below) reads
  `metadata_fetched_at` off each type's own catalog row (`Movies`/`Series`/`Episodes`), not off MediaItems itself,
  which has no such column
- Created *only* by a successful TMDB lookup (search result, or an IMDB id/URL resolved through TMDB) — never from
  freeform/manually-typed input. This is a deliberate policy, not just today's implementation default: nothing
  should ever reference a MediaItem that TMDB couldn't derive
- Movie and Series catalog rows each carry a `media_item_id` pointing at their MediaItem, created/refreshed
  alongside their own richer columns (director/runtime for Movie, creator for Series — those stay on Movie/Series
  themselves; MediaItem isn't a replacement for the full catalog row, just a shared cross-type reference point).
  This happens synchronously when the pick is first added, so it's always populated for Movie/Series
- Episode also carries a `media_item_id` now, unlike originally — populated only as a side effect of a successful
  `EpisodeService.refreshCatalogMetadata` run (the same call that resolves the episode's own `imdb_id` via TMDB's
  `external_ids`), not at episode-creation time. A freshly-imported, never-refreshed episode has no MediaItem yet;
  `EpisodeRoutes`' response exposes `mediaItemId` as nullable for exactly this reason. This asymmetry with
  Movie/Series (see above) is why Episode still keeps its own dedicated refresh route rather than being fully
  folded into the consolidated one — see "Metadata refresh" below
- WatchlistEntry references a MediaItem directly instead of duplicating title/year/rating itself (see below)
- IMDB's own rating is fetched separately from OMDb (`OmdbClient`, `OMDB_API_KEY`) since TMDB's API never exposes it
  (only its own `vote_average`) — optional, silently no-ops when the key is unset, never blocks an add/refresh. The
  "never blocks" guarantee lives inside `OmdbClient.getImdbRating` itself (a `runCatching` around the request,
  returning `null` on any failure) rather than in each caller — none of Movie/Series/Watchlist/EpisodeService wrap
  the call themselves, so the client has to be the one place this is actually enforced.
  IMDB rating is the *only* rating source anywhere in the app — TMDB's `vote_average`/`tmdb_rating` was fully
  removed (schema, backend, UI) rather than kept as a fallback, so the UI never needs to label a rating's source
  (no "IMDB"/"TMDB" prefix, just the bare number, e.g. `8.7`) since there's only ever one possible source. A row
  added before OMDb was wired in, or where OMDb had no match, simply shows no rating
- **Metadata refresh** is consolidated onto one route, `POST /media-items/{mediaItemId}/refresh-metadata`
  (`MediaItemService.refreshMetadata`, `routing/mediaitem/MediaItemRoutes.kt`) — replaces what used to be three
  near-identical per-type routes (`POST /movies/{id}/refresh-metadata`, `/series/{id}/refresh-metadata`,
  `/episodes/{id}/refresh-metadata`) with one that dispatches on the MediaItem's own `type`. Deliberately not
  club-access-checked, unlike the routes it replaces — a MediaItem is global, so "which club's membership" isn't
  well-defined; gated by plain `authenticate("auth-jwt")` only, the same posture `GET /movies/search` already uses.
  `MovieService.refreshByImdbId`/`SeriesService.refreshByImdbId` are new methods added alongside the existing
  pick-scoped `refreshMetadata(id, actingMemberId)` (kept as-is, still used internally by `ImportService`) rather
  than replacing it — reusing the pick-scoped path from here would have required a club/member context this global
  endpoint doesn't have. `EpisodeService.refreshCatalogMetadata` is the equivalent split for Episode: the club-
  access-checked `refreshMetadata(episodeId, actingMemberId)` now just checks access and delegates to it.
  - Episode's own `POST /episodes/{episodeId}/refresh-metadata` route deliberately still exists alongside the
    consolidated one, not fully folded in — a never-yet-refreshed episode has no `media_item_id` yet (see above),
    so it has nothing for the consolidated route to be addressed by. Once an episode has been refreshed at least
    once, refreshing it again works through the consolidated route too, via its now-populated `mediaItemId`. The
    frontend always calls the per-episode route (`episodesApi.refreshMetadata`) for this reason; Movie/Series
    always call the consolidated one (`mediaItemsApi.refreshMetadata`), since their MediaItem always exists by the
    time a refresh could be requested.
  - `POST /admin/metadata-refresh` (`AdminService.triggerMetadataRefresh`, site-admin only) runs the same sweep
    described below on demand, returning its `MetadataRefreshResult` synchronously — useful for testing/backfilling
    without waiting for the nightly run.
- **`MetadataRefreshJob`** (`service/MetadataRefreshJob.kt`) is a nightly sweep — scheduled via a plain in-process
  Ktor coroutine loop (`Application.scheduleNightlyMetadataRefresh`, 04:00 UTC, one hour after the existing nightly
  backup timer to avoid resource contention) rather than any new scheduling infrastructure, since none existed in
  this codebase before — that keeps every Movie/Series/Episode's TMDB/OMDb metadata from going stale, both
  backfilling anything never fetched and periodically re-checking already-fetched rows (IMDB ratings genuinely
  drift over time, not just for brand-new releases). Built specifically around OMDb's free-tier daily quota
  (1,000 requests/day), which is shared with every other caller of the same key (organic adds, manual refreshes):
    - Budget is 20% of the combined Movie+Series+Episode catalog size, recomputed fresh every run (not a fixed
      number) so it stays proportional as the catalog grows, and each individual refresh is paced with a fixed
      `delay()` between calls (`callDelay`, default 3s) rather than firing the whole batch back-to-back.
    - Priority, applied across all three types together (each repository's own `findRefreshCandidates` does the
      per-type SQL-level ordering, then the job merges and re-sorts before applying the shared budget): not-yet-
      released rows sort last regardless of anything else, then no-rating rows, then oldest-fetched first. A row
      fetched more recently than 14 days ago is skipped entirely unless it was released within the last 4 months
      (a rating that's still actively moving is worth checking every run even if just checked).
    - One candidate failing (a transient TMDB/OMDb hiccup, a since-deleted row) doesn't stop the run — best-effort,
      same posture `SeriesService.importSeasonsAndEpisodes`'s own per-episode loop already takes.

### Person

- A director (Movie/Episode) or creator (Series), normalized into its own table instead of stored inline —
  `name`, `imdb_id` (nullable, unique when set), `tmdb_id` (nullable, unique when set). `PersonRepository` (interface/
  dto/exposed split, same as every other domain) exposes a single `findOrCreate`, mirroring `MediaItemRepository`'s
  find-or-create-by-id pattern
- Deduplication prefers `tmdb_id` over `imdb_id` — TMDB's credits/`created_by` payload always includes a person's
  TMDB id up front, before the separate best-effort IMDB-id lookup even runs (see below), so a person gets one row
  from the very first reference instead of a fresh row every time a refresh runs ahead of that lookup resolving
- `Movies`/`Episodes` carry `director_person_id`; `Series` carries `creator_person_id` — both nullable FKs onto
  `people`, replacing what used to be inline `director`/`director_imdb_id`/`creator` text columns on each of those
  tables. `MovieRow.director`/`directorImdbId`, `EpisodeRow.director`/`directorImdbId`, and `SeriesRow.creator` are
  unchanged as externally-visible fields — each `Exposed*Repository` left-joins `People` to reconstruct them at read
  time, so this is purely an internal storage change; no API or frontend change came with it
- Director resolution (Movie/Episode) still does the same best-effort `TmdbClient.getPersonExternalIds` round trip
  as before to fill in `imdb_id` — that failure mode is unchanged, it just now feeds `PersonRepository.findOrCreate`
  instead of writing straight to a `director_imdb_id` column. Creator resolution (Series) does *not* do this lookup
  yet — nothing reads a creator's IMDB id today, so the extra TMDB call wasn't added; TMDB's `created_by` entries
  already carry each creator's own TMDB person id for free (`TmdbCreator.id`, previously uncaptured), which is
  enough on its own to dedupe correctly. A later pass can add the IMDB lookup the same way director resolution
  already works
- Bulk season/episode import (`SeriesService.importSeasonsAndEpisodes`) also resolves each episode's
  `director_person_id`, since the same bulk `/tv/{id}/season/{n}` response already includes per-episode crew — but,
  like the rest of that bulk path, skips the extra per-person IMDB lookup to avoid one TMDB call per episode. A full
  `EpisodeService.refreshMetadata` still resolves the IMDB id later, same as before this change

### Movie

- Split into a **global catalog row** (deduplicated by `imdb_id`, shared by every club that picks the same real movie)
  and a **per-meeting pick row** (`chosen_by`, `custom_title`, `display_title_preference`, `watch_link` — the
  club-specific facts about one meeting's choice). The pick's id is the externally-visible "movie id" everywhere (
  routes, reviews) — the catalog row is an internal implementation detail most code never sees directly.
- Any member can add to any meeting; adding by `imdb_id` reuses the existing catalog row if another club (or an earlier
  meeting) already picked it, refetching nothing. Adding the same movie to the same meeting twice is rejected (a DB
  unique constraint on `(meeting, movie)`, not just an app-level check) — the same movie can still be picked again
  at a *different* meeting, since rewatch-and-re-review is expected (see ratings below)
- Added via IMDB URL → extract `tt` ID → TMDB API fetch, or via title search (`GET /movies/search`, picks by
  `tmdb_id`) — either path resolves through TMDB, so either way the catalog row also gets a linked MediaItem (see
  above)
- Cached TMDB metadata (on the catalog row): `original_title`, `original_language` (ISO 639-1), `translations` (TMDB's
  per-language `/translations` endpoint, fetched via `append_to_response` — each entry has a language code, country
  code, TMDB's English name for that language, and the translated title; entries with no title override are dropped,
  see `TmdbTranslations.toTranslations`. Replaces the old per-country `alternative_titles`, which was keyed the wrong
  way for language-based resolution and is gone entirely, not kept alongside), year, director, runtime, genre,
  `origin_country`, `production_countries` (a second, distinct country list — TMDB's full production-country objects,
  not just origin codes), IMDB rating (via OMDb, see MediaItem above — TMDB's own `vote_average`/`tmdb_rating` was
  removed entirely, see MediaItem above), poster (stored in S3), `metadata_fetched_at`. The catalog row's own
  `poster_s3_key` column is long-unused/always null (see MediaItem above) — the API's `posterUrl` field is instead
  resolved by joining `MediaItems` through the catalog row's `media_item_id` (same join shape as `director`/`People`
  below), so it's null exactly when there's no linked MediaItem. Used by the meeting detail page's `MovieSection`
  (thumbnail + larger expanded view) and the Calendar tab's poster grid (see Schedule Model below). Also
  `director_imdb_id` — resolved from the credited director's TMDB *person* id (`credits`
  crew entry, job `"Director"`) via a second best-effort `/person/{id}/external_ids` call
  (`TmdbClient.getPersonExternalIds`); like the OMDb rating lookup, a failure here (rate limit, no linked IMDB page)
  never blocks adding/refreshing the movie itself, it just leaves `director_imdb_id` null. Used to link the
  director's name to their own IMDB page, separate from the movie's own `imdb_id`/`ImdbLink`
  (`kind="name"` vs the default `kind="title"`). `director`/`director_imdb_id` are the catalog row's externally-visible
  shape only — see Person above for how they're actually stored (a normalized `people` row via `director_person_id`,
  not inline columns)
  `display_title_preference` (ORIGINAL|CUSTOM|LANGUAGE, default ORIGINAL) lives on the pick row, alongside
  `display_language_code` (set only when preference is LANGUAGE — a language icon on the movie/series detail view
  opens a dialog listing that item's `translations` to pick from). Resolving ORIGINAL/CUSTOM/LANGUAGE into an actual
  display string is a pure client-side function (`resolveTitle` in `frontend/src/utils/title.ts`), not done
  server-side — it only needs data already in the API response (the pick's own fields + the club's language lists),
  so there was no reason to thread it through every read path in `MovieService`/`SeriesService`. Algorithm: CUSTOM
  wins outright when set. Otherwise, if the original title's own language is *not* on the club's `ignored_languages`,
  the original always wins outright too — LANGUAGE/`preferred_languages` overrides only ever come into play once the
  original itself is something the club doesn't want to see. Once the original is ignored: LANGUAGE wins if set and
  a matching translation exists; else try `preferred_languages` in rank order, first match wins; else fall back to
  any non-ignored translation, or the original title anyway if there's truly nothing better. (ENGLISH used to be a
  third preference value but was dropped — it was never actually resolved anywhere server-side or client-side;
  LANGUAGE + `display_language_code` is a strict superset)
- Metadata can be manually refreshed (for unreleased films with missing fields) — refreshing from any one pick updates
  the shared catalog row for every other pick of the same movie
- Separate "where to watch" link (e.g. HBO, Netflix, magnet link) — per-meeting-pick, not global
- Per-member **ratings**: quality scale + sentiment scale (both optional) — keyed to the per-meeting pick, not the
  global movie, since the same movie rewatched at a later meeting can get a fresh rating. `PUT /movies/{id}/review`
  overwrites quality, sentiment, and comment together in one call; `PATCH /movies/{id}/review/quality` and
  `.../review/sentiment` (`MovieService.rateQuality`/`rateSentiment`, backed by `MovieRepository.updateReviewQuality`/
  `updateReviewSentiment`) each touch only their own field, added so `InlineRatingEditor`'s two independent dropdowns
  (one per rating) don't have to echo the untouched field/comment back on every save just to avoid clobbering it.
  The two repository methods use an atomic Exposed `upsert` (`INSERT ... ON CONFLICT`), not a check-then-act
  `insert`/`update` — with two independent PATCH calls now able to fire concurrently for a first-time rating (quality
  and sentiment saved in quick succession), a non-atomic version could have both transactions see "no review yet"
  and race on the insert. Episode has the identical split; Series/Season don't (nothing in the UI rates them inline
  the way the meetings table rates Movie/Episode, so splitting them wasn't done)
- Per-member **comments** (free text, optional)
- Deleting a pick removes only that meeting's choice; the shared catalog row (and any other club's pick of it) is
  untouched
- A pick can be moved to a different meeting (`PATCH /movies/{movieId}` with a `meetingId` field, `MovieService.moveToMeeting`
  -- folded into the same PATCH used for custom title/display preference/watch link edits, rather than a dedicated
  `POST .../move`, since which meeting a pick belongs to is just another field on the resource) without
  losing its reviews/custom title/watch link — it repoints the *same* `MeetingMovies` row's `meeting_id` rather than
  deleting and re-adding, reusing the same `MovieRepository.updateMeeting` primitive `MeetingService.mergeMeetings`
  already used for merging a whole meeting's movies at once. Both meetings must belong to the same club, and the
  movie can't already be picked at the target. The meetings table (`MeetingsPage`) exposes this as `@dnd-kit`
  drag-and-drop (`useDraggable`/`useDroppable`, same library the Watchlist board uses) — dragging a movie/episode
  row and dropping it anywhere within a different meeting's block. The drag `attributes`/`listeners` live on a
  dedicated leading icon column (`DragIndicatorIcon`) rather than the whole `TableRow`, matching the Watchlist
  card's own handle — `useDraggable`'s `setNodeRef` still marks the whole row (dnd-kit's node vs. listeners split:
  the node is what gets measured/hit-tested, only the pointer listeners that start a drag need to live on the
  smaller handle)
- There's no standalone "search TMDB and add a movie without opening a meeting first" page — a club-level
  `MoviesPage` briefly existed for this, but it was a thin, redundant wrapper (`movieService.searchMovies`,
  `addMovieByTmdbId`, `WatchlistService.addEntry`, no dedicated backend endpoint of its own) once the meeting
  detail page's own "Add" toggle (below) and the Watchlist's own add form covered the same two destinations. The
  club-level Series tab (`SeriesListPage`) stays, though, deliberately — unlike Movies, it's also the only place
  that lists a club's already-followed series and links into a series' own detail page, not just a search-and-add
  form, so removing it would strand that browsing capability
- `MeetingDetailPage`'s Movies/Episodes sections don't show their add-movie/assign-episode forms by default — an
  "Add: Movie / Series" `ToggleButtonGroup` above both sections controls a `showAddForm` prop on `MovieSection`/
  `EpisodeSection`, so only the chosen one's form renders (re-clicking the active choice collapses it). Purely a
  visibility toggle on top of each section's pre-existing add logic, not a new flow — the Episodes section's
  "Up next" quick-add suggestion chips are exempt, staying always visible as a compact shortcut

### Series → Season → Episode

- Parallel side track; runs alongside movies, can share the same meeting dates
- Same global-catalog-vs-per-club-pick split as Movie, but goes one level further: **Series, Season, and Episode are all
  global**, deduplicated by `imdb_id` (Series) / `(series, number)` (Season) / `(season, number)` (Episode) and shared
  by every club following that series. Only the top-level "my club is following this series" fact (`chosen_by`,
  `custom_title`, `display_title_preference`) is per-club — that pick's id is what routes address as the series id;
  Season/Episode ids are the global ones directly, since they have no per-club fields of their own. A club can only
  pick a given series once (`(club, series)` unique constraint); assigning the same episode to the same meeting
  twice is likewise rejected (`(meeting, episode)` unique constraint)
- Because Episode is global but a meeting is inherently club-specific, episode-to-meeting scheduling is its own join (
  many clubs can each schedule the same global episode to their own different meeting) rather than a field on Episode.
  Moving an episode to a different meeting (drag-and-drop on the meetings table, same as Movie above) has no
  dedicated "move" endpoint or service method — the join row has no fields of its own to preserve, so the frontend
  just composes the existing `unassignFromMeeting` + `assignToMeeting` calls
- **Ratings are per member per global entity, not per club-pick** — a member has exactly one rating for a given
  series/season/episode regardless of which club they watched it through; any club sharing that entity sees the same
  rating. This is the opposite of Movie's per-pick reviews, deliberately: Movie supports rewatch-and-re-review,
  Series/Season/Episode assume a linear, watched-once progression
- Series cached TMDB metadata: `original_title`, `original_language`, `translations`, year, genre, `origin_country`,
  `production_countries`, IMDB rating (via OMDb, see MediaItem above), creator (a normalized `people` row via
  `creator_person_id`, see Person above — no IMDB-id resolution for it yet, unlike director), poster,
  `metadata_fetched_at` — no director/runtime (those are per-episode, not per-series). Same `translations`/
  `display_title_preference`/`display_language_code`/client-side resolution as Movie (see above) — `ClubSeries` has
  its own `display_language_code` column, separate from `MeetingMovies`'
- Adding a series through the UI (by IMDB URL or by `tmdb_id` via title search — `SeriesService.addSeries` /
  `addSeriesByTmdbId`) immediately triggers `importSeasonsAndEpisodes` best-effort, instead of leaving Season/Episode
  empty until someone visits `SeasonDetailPage` and adds them one at a time. CSV import already did this explicitly
  (see Existing Data below) — this extends the same behavior to the manual-add path. Since that initial trigger is
  wrapped in `runCatching` (a TMDB hiccup shouldn't fail the add itself), a transient failure partway through (rate
  limit, timeout) can leave the catalog permanently incomplete with no error surfaced — `importSeasonsAndEpisodes`
  is idempotent and re-runnable, but nothing called it again automatically. `POST /series/{seriesId}/import-seasons`
  exposes it directly (a "Refresh seasons/episodes" button on `SeriesDetailPage`) as the recovery path — re-running
  only fills in what's missing, never duplicates what's already there
- `importSeasonsAndEpisodes` treats OMDb (IMDB) as the numbering source of truth, not TMDB — some shows' TMDB entries
  number episodes by original broadcast order rather than the internationally-known release order (e.g. Cowboy
  Bebop), which OMDb doesn't share. Each TMDB episode is matched to an OMDb one by title similarity
  (`episodeTitleSimilarity`); a confident match's OMDb number wins, an unmatched one falls back to TMDB's own number.
  "Already exists" is checked by title identity against episodes already in the DB *before this run started* (a
  snapshot taken once, not re-queried per episode) — comparing against a sibling created earlier in the *same* run
  was a real bug: a two-parter's two halves (e.g. "Jupiter Jazz (1)"/"(2)") can score above the match threshold
  against each other, so the second half was silently treated as a duplicate of the first and never created.
  `(season, number)` collisions are still tracked live across the whole run, separately from the identity check,
  since that's a real DB constraint rather than a question of episode identity
- Episode cached TMDB metadata: `air_date`, `overview`, `runtime`, director, `director_imdb_id` (a normalized
  `people` row via `director_person_id`, see Person above, resolved the same best-effort TMDB-person-id → IMDB-id
  way as Movie), `imdb_id` (the episode's own, from TMDB's per-episode
  `external_ids` — requested via `append_to_response` on the same call as the rest of an episode's metadata, unlike
  `director_imdb_id` which needs its own separate `/person/{id}/external_ids` round trip), `metadata_fetched_at`, and
  now also its own `imdb_rating` — fetched from OMDb (see MediaItem above) using the episode's own `imdb_id` the
  moment `refreshMetadata` resolves it, same best-effort/never-blocks pattern as Movie/Series. Null until a refresh
  has run (same as `imdb_id` itself); the meetings table only ever shows the episode's own rating, blank if it
  doesn't have one yet — no longer falls back to the parent series' rating (dropped: looked like the episode had a
  rating when it was really the series' aggregate). No title split (the CSV/user-entered `title` is
  the only one) and no
  genre/country/creator (those live at the series level). `imdb_id` is null until something actually calls
  `EpisodeService.refreshMetadata` on that episode — the bulk `/tv/{id}/season/{n}` catalog import
  (`SeriesService.importSeasonsAndEpisodes`) doesn't include per-episode external ids, so a freshly-imported
  episode has no IMDB link yet
- Episode TMDB lookup is always best-effort: fetched automatically when the parent series has a `tmdb_id`, silently
  skipped otherwise, never blocking episode creation (unlike Movie/Series, an episode has no id of its own to look up
  by)
- Every episode listing in the UI prefixes the episode with its "S#E#" code. `Episode` itself only carries
  `seasonId`, not the parent season's own `number`, so this is resolved via `GET /seasons/{seasonId}`
  (`SeasonService.getById`) — same club-membership-derived permission check as `SeasonService.rate`. Pages that
  already know a single fixed season (`SeasonDetailPage`) fetch it directly; pages that can show episodes spanning
  several seasons/series at once (`MeetingsPage`, the meeting detail page's Episodes section) use a shared
  `useSeasonNumbers` hook that resolves every distinct `seasonId` on the page in parallel into one lookup map. The
  shared `episodeCode()` util (`frontend/src/utils/episode.ts`) falls back to just "E#" while the season number is
  still loading, rather than blocking the row on it
  - Both halves zero-pad to the width of the largest number they could show (e.g. `S0E001` in a 130-episode
    season) — `useSeasonNumbers` also resolves, per distinct `seasonId`, the season's siblings (via
    `GET /seasons/{seasonId}/siblings`, `SeasonService.listSiblingSeasons` — every season sharing that season's
    parent series, resolved straight from the season the same way `getById` derives access, without the caller
    needing the club-scoped series pick id `listSeasons` requires) for the season-number digit width, and the
    season's own episode list for the episode-number digit width (scoped to *that* season, not the whole series).
    `SeasonDetailPage` derives both directly from data it already loads (its own `listSiblings` call plus the full
    episode list already shown on the page) rather than going through the shared hook. `episodeCode()` falls back
    to unpadded numbers when a width isn't known yet, same "never block the row" principle as the season-number
    fallback above
- When assigning an episode to a meeting, the UI suggests one "up next" episode per series the club follows —
  the earliest (season, then episode number) episode of that series not yet scheduled to any of the club's own
  meetings (`GET /clubs/{clubId}/episodes/next-suggestions`, `EpisodeRepository.findNextUnscheduled`). Series with
  nothing left to suggest (fully scheduled, or no episodes imported yet) are silently omitted, not an empty/error
  state. Scoped per club: another club scheduling the same global episode doesn't affect this club's own suggestion.
  A series is also skipped once it's no longer running (TMDB's own `status` field, e.g. "Ended"/"Canceled" — new
  `series.status` column, refreshed the same way as the rest of a series' cached TMDB metadata) *unless* the club is
  actively watchlisting it (`WatchlistRepository.existsByClubAndMediaItemImdbId`, keyed by `imdb_id` rather than a
  `mediaItemId` since `SeriesRow` doesn't carry one) — an ended show isn't worth nudging towards continuing on its
  own, but a club that's deliberately queued it up to catch up on clearly still wants the nudge. A series with no
  `status` yet (not refreshed since this field was added) is treated as still running, not filtered out
- CSV import of series sources the **full** Season/Episode catalog from TMDB up front (`SeriesService.importSeasonsAndEpisodes`
  — every season, every episode, including ones the club never watched), then matches each CSV row onto it by
  `(season_number, episode_number)` rather than trusting the CSV's own row structure to define the catalog. A CSV row
  that doesn't match a real TMDB episode/season is a warning, not a silently-misparsed row. If the series can't be
  matched to TMDB at all, import falls back to creating seasons/episodes from the CSV alone (today's original
  behavior, preserved as a fallback, not a regression)

### WatchlistEntry

- Personal per member per Club; visible to all club members
- References a **MediaItem** directly (movie or series) instead of storing its own title/year/rating — added by
  search only, no freeform/manual entry (see MediaItem above). A given (club, member, MediaItem) triple can only
  appear once — a DB unique constraint, not just an app-level check
- Title display uses the same `resolveTitle` language resolution every Movie/Series pick uses, even though an entry
  is just a MediaItem reference with no pick of its own to source `originalLanguage`/`translations` from directly.
  `MovieRepository`/`SeriesRepository.findCatalogTitleInfoByMediaItemIds` (batched, keyed by `media_item_id`) looks
  up the entry's underlying Movie/Series *catalog* row for just those two fields; `WatchlistService` composes this
  onto every `WatchlistEntryRow` it returns. There's no per-entry `customTitle`/`displayTitlePreference`/
  `displayLanguageCode` at all (no storage for it, unlike Movie/Series picks), so an entry's title always resolves
  as if `ORIGINAL` — genuinely per-entry overrides would need new columns on `WatchlistEntries` itself. This still
  needs a real catalog row to exist, though (`originalLanguage`/`translations` live only there, never on MediaItem
  itself) — `WatchlistService.fetchMovieMediaItem`/`fetchSeriesMediaItem` used to call `mediaItemRepository.findOrCreate`
  directly, which creates *only* a MediaItem, never the Movie/Series catalog row alongside it. An item added
  straight to the Watchlist (never picked to a meeting, or for a series, never added to the club's series list)
  therefore had no catalog row at all, so `resolveTitle` (frontend `utils/title.ts`) always fell back to the raw
  original title — the club's `ignoredLanguages`/`preferredLanguages` were silently never applied to it, a real,
  previously-unnoticed bug. Fixed by delegating those two methods to `MovieService.findOrCreateCatalogMediaItem`/
  `SeriesService.findOrCreateCatalogMediaItem` instead — the same TMDB-fetch-and-cache path `createFromTmdb` already
  uses for a meeting pick/club series add, minus actually picking it to anything, so a Watchlist-only add gets the
  identical catalog row (backed by `MovieRepository`/`SeriesRepository.findOrCreateCatalogEntry`, the same
  find-or-create-and-refresh upsert `create` already used internally, now also exposed standalone).
  - Entries added *before* this fix are self-healing now, on two independent paths, rather than staying
    permanently blank until someone happens to remove and re-add them:
    - **Read time**: `WatchlistService.enrichCatalogTitles` checks which entries in the batch it's about to return
      have no matching catalog row (`Movie`/`SeriesRepository.findCatalogTitleInfoByMediaItemIds` simply omits
      them from its result map), and runs `backfillMissingCatalogRows` for exactly those — concurrently
      (`coroutineScope`/`async`/`awaitAll`, since a whole club's backlog can be dozens of entries at once and each
      backfill is its own TMDB/OMDb round trip), best-effort per entry (`runCatching`, so one TMDB hiccup doesn't
      fail the whole page load), then re-queries once more to pick up whatever succeeded. `listEntries`/`moveEntry`
      had to become `suspend fun` for this (they now make TMDB calls, not just DB reads).
    - **`MetadataRefreshJob`**: `MovieRepository`/`SeriesRepository.findWatchlistOnlyCandidates` finds MediaItems
      referenced by a Watchlist entry with no catalog row at all (a plain SQL join — `MediaItems.innerJoin(
      WatchlistEntries).leftJoin(Movies)`/`.leftJoin(Series)`, filtered to the missing side — not a call into
      `WatchlistRepository`, keeping repositories independent of each other as usual), merged into the job's
      regular candidate list. Distinct from `findRefreshCandidates`, which only ever *refreshes* rows that already
      exist — without this, these entries are invisible to the nightly/admin-triggered sweep entirely, since
      there's nothing in `Movies`/`Series` for it to find. This is what actually fixes the backlog for an entry
      nobody happens to load the Watchlist page for; the read-time fix above only ever touches entries someone's
      current request happens to include.
    - Both call the exact same `MovieService`/`SeriesService.refreshByImdbId` used by the consolidated MediaItem
      refresh endpoint (see MediaItem above) — no new fetch-and-cache logic, just two more triggers for the one
      that already existed.
- `WatchlistPage` is one full-width section per club member (`WatchlistMemberSection`) — viewer's own section
  first, everyone else after in the club's rotation order — each a CSS grid of poster cards
  (`grid-template-columns: repeat(auto-fill, minmax(150px, 1fr))`, so a row fits as many cards as its width
  allows with no JS measurement needed) rather than the old side-scrolling Trello board of fixed-width columns.
  Movies and series share one mixed list per member, not two separately-ordered ones — `position` is scoped to
  just `(club, member)`, not `(club, member, MediaItem type)` — so a movie and a series can sit adjacent and swap
  directly (`ExposedWatchlistRepository.create`'s "next position" and `WatchlistService.moveEntry`'s sibling
  lookup both dropped the type filter; `V29__watchlist_mixed_position.sql` renumbered every pre-existing row per
  member, movies keeping their relative order first, series after). Each member's section still gets its own
  `DndContext`, so a card can never be dragged into a different member's section — entries are personal,
  ownership isn't reassignable. `PATCH /watchlist/{id}` (a `position` field, not a dedicated `POST .../move`) takes
  a target index directly
  (`WatchlistService.moveEntry(entryId, actingMemberId, targetPosition)`, clamped to the list's bounds) and shifts
  every sibling between the entry's old and new position in one call — replaced an earlier adjacent-swap-only
  version (`MoveDirection` UP/DOWN) that made the frontend replay one call per slot crossed to drag an entry any
  real distance, the same "these ids, in this order, become positions 0..N-1" idiom
  `ClubService.assignContiguousPositions` already uses for rating-option reorder. Any club member may reorder any
  list (a shared, collaboratively prioritized list — not owner-only, even though it's now someone else's list);
  deleting an entry stays owner-only (`WatchlistService.requireOwnedEntry`). Drag-and-drop (`@dnd-kit`,
  `rectSortingStrategy` for the grid layout) is the only way to reorder now — the up/down icon buttons this used
  to offer alongside it were dropped. Reordering is optimistic, like the Meetings table's inline rating save
  above: `WatchlistPage` applies the new order to local state (via `useAsync`'s `setData`) the instant a drag ends,
  rolling back only on a failed PATCH — dnd-kit's own drag transform is purely visual and resets the moment the
  card is dropped, so without this the card visibly snapped back to its pre-drag position and only jumped to the
  real spot once the request resolved. Adding an entry
  is one form (a Movie/Series toggle picking which `TmdbSearchAutocomplete` to search, same toggle pattern as
  the meeting detail page's own Add button) inside the viewer's own section, not two separate type-specific forms
- No freeform field on an entry — `notes` existed briefly but was removed (V27 migration) once the board layout
  shipped, since per-card free text didn't fit it and it was the last remaining editable field besides
  position/deletion
- Movies only (not Series) can be moved between a meeting pick and the watchlist, in either direction, but the two
  directions work differently. Meeting-to-watchlist (`MovieSection.handleMoveToWatchlist`) has no dedicated backend
  endpoint — the frontend composes the existing add + delete calls (add to the watchlist via the movie's `tmdbId`,
  then delete the meeting pick only once that succeeds, so a rejected add leaves the pick untouched), same-member
  only since a pick's own owner is doing the moving.
  Watchlist-to-meeting is a dedicated atomic call instead, `WatchlistService.moveEntryToMeeting` — exposed not as
  its own route but as a `fromWatchlistEntryId` field on the existing `POST /meetings/{meetingId}/movies` (the same
  "add a movie to this meeting" endpoint the `imdbUrlOrId`/`tmdbId` paths already use, since the result is the same
  kind of resource either way: a new movie pick under that meeting), rather than a bespoke
  `POST /watchlist/{entryId}/move-to-meeting/{meetingId}`. `MovieRoutes.movieRoutes` takes `WatchlistService` as a
  second parameter just to dispatch this one case. The service method itself injects `MovieService` — a Service
  depending on another Service, same pattern `MovieService` already uses for `ClubService` — to reuse `addMovie`,
  and, deliberately,
  *not* owner-restricted: any club member may schedule a movie sitting in someone else's Watchlist onto a meeting,
  the same as any member can already add a brand-new movie to a meeting from scratch. This needed one atomic
  service call rather than the same add-then-delete composition the other direction uses, specifically because the *delete*
  half (`deleteEntry` → `requireOwnedEntry`) is still, and should stay, owner-only for a raw delete — a non-owner's
  composed move would add the movie fine, then 403 on the delete, leaving the movie duplicated in both the meeting
  and the original owner's watchlist. The target-meeting picker is an `Autocomplete` ordered by
  `orderMeetingsByProximity` (`frontend/src/utils/meetings.ts`, shared with the meeting detail page's swap/merge
  picker — see Schedule Model above), anchored to today's date rather than a specific meeting since there's no
  "current meeting" context on the Watchlist page to measure against

### RatingScale

- Two per Club (quality + sentiment); ordered list of configurable labels
- Seeded with Portuguese defaults at Club creation
- Each option also carries a `color` (hex string, e.g. `#2E7D32`), used for chart/UI display — required, not optional,
  since every option needs one to render consistently. Admins can rename/recolor/reorder/add/remove options after
  Club creation (`PATCH /clubs/{clubId}/rating-options/{optionId}`, `PUT .../rating-scales/{scaleId}/order`,
  `POST .../rating-scales/{scaleId}/options`, `DELETE .../rating-options/{optionId}?reassignToOptionId=...`).
  Deleting an option requires naming another option in the *same* scale to take over any reviews already using it
  (`ClubService.deleteRatingOption` fans out to `reassignRatingOption` on `MovieRepository`/`SeriesRepository`/
  `SeasonRepository`/`EpisodeRepository` before deleting the option row itself — repositories still don't depend on
  each other, so this cross-entity composition lives in the service, same as `SeriesService`'s own multi-repository
  work) — the last remaining option in a scale can't be deleted, since there'd be nothing to reassign to. After
  deleting, the survivors' `position` values are immediately renumbered to stay contiguous `0..N-1` via a shared
  private `assignContiguousPositions` helper (also used by `updateRatingOptionOrder`, which does the same
  "these ids, in this order, become positions `0..N-1`" assignment from a caller-supplied order instead of the
  current DB order) — every other consumer of `position` (rank display in `InlineRatingEditor`'s `rankOf`,
  `createRatingOption`'s next-position-is-`size` calculation) assumes no gaps, so this can't be deferred to
  "whenever the next reorder happens to fix it". `RatingScalesSection` (`ClubOverviewPage`) fetches its options via
  its own local `useAsync`, separate from the club-level one — every mutation here (color/label edit, reorder,
  add, delete) passes that hook's own `silentReload` as `onChange`, not `reload`, for the same reason as the
  member-color editor below: a spinner-flash on every drag-commit is disruptive, not informative
- Every place a user picks a color by hand (a rating option's color, a new option's initial color, a member's own
  color) uses a shared `PastelColorPicker` (`frontend/src/components/PastelColorPicker.tsx`) instead of a native
  `<input type="color">` — a hue-only slider at a fixed pastel saturation/lightness (`frontend/src/utils/
  pastelColor.ts`), so every color it can produce is pastel by construction rather than relying on the user staying
  within some band. Storage is still a plain hex string, unchanged. This only constrains user *choices* going
  forward — the seeded default palettes above are deliberately not all-pastel (quality mixes pastel and solid) and
  aren't retroactively touched; a pre-existing non-pastel color is left alone until the member/admin actually
  drags the picker themselves, at which point the thumb starts at that color's closest hue on the pastel band
- Default seeding gives each scale its *own* six-color best-to-worst palette, matching the original spreadsheet's own
  chip colors per option (see `samples/img_1.png` for quality, `img_2.png` for sentiment) rather than a single shared
  gradient reused across both scales — quality mixes pastel and solid chips, sentiment is consistently pastel;
  quality's positive end is green, sentiment's is blue. `V17`/`V18__rating_scale_default_colors*.sql` retrofit
  existing clubs' still-default-colored options to this palette (each matched by exact old label+color together, so
  a club that already customized a color is untouched). Since chips range from pale to solid, the frontend picks
  white-vs-dark chip text per option by luminance (`frontend/src/utils/color.ts`) rather than assuming either
- The Meetings table's per-member rating box (`InlineRatingEditor`) is driven by two personal display settings —
  gradient blend percent (0–50%, how much of the box blends between the quality and sentiment colors around the
  midpoint) and fill content (`Number` = rank digit, `Description` = full written label, `Initials` = the label's
  first letter, `No text` = color only, no label) — held in `frontend/src/settings/RatingDisplayContext.tsx` and
  persisted to `localStorage`, not on Member server-side, since it's a personal display preference like a theme
  toggle rather than club data. Edited via a Tune-icon button next to the Meetings page heading (the popover
  widened 240px → 300px to fit four toggle buttons instead of three without crowding). `Description`/`Initials`
  used to be one option (`Description`) that silently swapped to a first-letter fallback under the `sm` breakpoint
  — real testing at the time found the full label genuinely only
  leaves room for one member's column on a 390px phone, so the fallback itself was the right call, but *which one
  applies* wasn't actually the viewer's choice. Split into two always-on, explicitly-selected options instead, so
  a reader can deliberately pick either trade-off (e.g. still wanting full labels on a phone held landscape)
  rather than have screen width decide for them. A rating that hasn't been given renders with no fill color at
  all (fully transparent, no text regardless of the fill-content setting) — never the other rating filling the whole
  box — so fill color only ever represents a rating that was actually given; the blend band itself is only ever
  drawn when both quality and sentiment are set. The box's own dashed outline (in the member's own club color)
  stays visible until *both* ratings are set, not just while the cell is fully unrated — a half with only one of
  the two given is still half-transparent, and without the outline that half would have no fill and no border,
  leaving nothing to show it's still clickable. Hovering the box shows a structured
  tooltip (member name, then one line per scale with a small dot in the option's own color and its label, or a
  muted "Not rated") instead of the old single-line "Member: label / label" string, which read as a run-on and
  gave no visual weight to color
- The box's width isn't a fixed guess (it used to be two hardcoded constants, 34px compact / 136px description) —
  it's computed from the widest content the *scale itself* could ever produce: digit count of `scale.options.length`
  for `Number` mode, `1` for `Initials`, the longest actual option label for `Description` (now always full-length,
  see above — no small-screen exception left to account for), floored at 1 for `No text`/empty.
  `calc(${maxContentLength * 2}ch + 20px)` — `ch` rather than a raw px count, so the box also scales with the
  viewer's browser font-size/zoom. Every `InlineRatingEditor` in the table reads the same `scales`/`fillWith`, so
  every cell computes the identical width independently — no shared-parent measurement needed for cells to stay
  consistent with each other. Deliberately
  sized to the scale's worst case, not the specific option a given cell shows: a club with a long custom label (or
  more than 9 options in a scale) needs the box wide enough to never truncate that content anywhere it could
  appear, even in cells currently showing something shorter
- Saving a rating in the Meetings table, and the table more generally, doesn't reload-and-flash the whole page.
  `useAsync` exposes a `silentReload` alongside `reload` — same refetch, but never sets `loading`, so the
  `AsyncState` wrapper never unmounts the table for it (no spinner, no lost scroll position, no closed popovers).
  `MeetingsPage` uses it both after a page-level mutation (a drag-and-drop move) and via `useSmartPolling`
  (`frontend/src/hooks/
  useSmartPolling.ts` — pauses while the tab is hidden, fires immediately on return) every 5 seconds, so other
  members' concurrent changes show up without a manual refresh. A failed background poll is silently dropped rather
  than surfaced, since whatever's already on screen is still valid. `ClubOutletContext` (the club-detail fetch every
  club-scoped page shares) exposes the same `silentReload` alongside `reload` — `ClubOverviewPage`'s member-color
  editor uses it specifically (a per-drag-commit save that shouldn't flash the entire Overview page — tabs, every
  other section — back to a spinner), while genuinely structural member changes (add/remove/role-change) still use
  the full `reload`, since those actually add/remove table rows. `ClubLayout` itself also `useSmartPolling`s its own
  `club` fetch (7.5s) — the one piece of club-scoped state every nested page shares — so a language-preference edit
  (`LanguagePreferencesSection` calls the outlet's `silentReload` on save, same pattern as member color) or a rating
  scale's color/label edit propagates to any already-open Meetings/Series/Season/meeting-detail page too, not just
  the tab it was made from. Rating scales aren't part of `club`, though (`RatingScalesSection` fetches them
  separately) — every page that reads them (`MeetingsPage`, `MeetingDetailPage`, `SeriesDetailPage`,
  `SeasonDetailPage`) folds their own scales fetch's `silentReload` into that same page's existing poll callback
  rather than a fifth separate polling mechanism
- Saving an inline rating doesn't refetch at all, though — it's optimistic. `useAsync` also exposes a `setData`
  functional setter, and `MeetingsPage.patchMovieReview`/`patchEpisodeReview` write the one changed review straight
  into local state *before* the PATCH fires, rolling back only on failure; the 5s poll reconciles regardless, so
  there's no reload on the success path. Before this, a one-cell change waited on two full round trips (the save,
  then a `silentReload` refetching the club's entire meeting history) before showing anything, which read as
  visibly slow. Two details this needs to get right:
  - Rollback is a compare-and-swap (`matchesCurrent`), not an unconditional restore of the captured snapshot —
    quality and sentiment fire as two independent, unsequenced PATCHes, so a failed save must no-op its rollback
    once a newer save has already moved that cell away from what it wrote, instead of clobbering it
  - Both helpers `findIndex` the target meeting and pick and replace just those two slots, rather than `.map()`ing
    every meeting and pick in the club's history on every click — and `MeetingRows`/`MovieRow`/`EpisodeRow` are
    `React.memo`'d, with `patchMovieReview`/`patchEpisodeReview` and a single lifted `registerRow(meetingId, el)`
    wrapped in `useCallback`, so the referential equality that buys is not immediately thrown away by new prop
    identities each render. `scales` still gets a fresh array reference on every poll, so rows do re-render on that
    cadence either way
  - `patchMovieReview`/`patchEpisodeReview` are thin wrappers around a shared `patchPickReview` — the two were
    identical apart from which collection (`movies`/`episodes`) and pick-id field they read/wrote, so
    `patchPickReview` takes those as accessor callbacks (`getPicks`/`withPicks`/`matchPick`/`getReviews`/
    `withReviews`/`createIfMissing`) instead of duplicating the `findIndex`/`matchesCurrent`/`upsertReview` wiring
    twice. `MovieRow`/`EpisodeRow` each compute a single `myReview` (the viewer's own review for that pick) once,
    shared by both `handleSaveQuality`/`handleSaveSentiment` — they used to each run their own separate
    `pick.reviews.find(...)` for the same review
- Light/dark theme: `theme.ts` already declared `colorSchemes: { light: true, dark: true }` (MUI's CSS-vars mode)
  plus `defaultColorScheme: 'light'` so a fresh visitor always starts light rather than following OS preference. A
  sun/moon `IconButton` in `AppLayout`'s nav bar calls MUI's own `useColorScheme().setMode(...)`, toggling directly
  between `'light'`/`'dark'` (no third "system" state, to keep it a simple binary toggle matching the app's other
  personal-preference toggles) — MUI persists the chosen mode to `localStorage` itself, no app code needed for that
  part. No component-level dark-mode-specific styling was needed elsewhere; the app already used theme-relative
  color tokens (`text.secondary`, `Paper`, etc.) throughout rather than hardcoded hex values

## Schedule Model

- Schedule is pre-generated for a full year at a time (done at year-end for the coming year)
- Each Meeting has an optional `assigned_member` derived from the round-robin rotation
- The rotation order is a simple ordered member list on Club, used only at generation time — not enforced at runtime.
  `RotationSection` (`ClubOverviewPage`) sends `PUT /clubs/{clubId}/rotation` immediately after each reorder (no
  batching "Save" button), reverting the local order on a failed save — same pattern as the member-color editor.
  Both this and `LanguagePreferencesSection`'s equivalent immediate-save (see Club above) read/write their local
  state through React's functional `setState` updater form rather than a closed-over variable — two rapid actions
  (e.g. clicking "move up" twice, or removing two chips) can both fire from the same render before React
  re-renders in between, and a plain closure read in that window would have the second action compute from the
  same stale array the first one saw, silently dropping whichever save resolves last. Both wrap their `setState`
  call(s) in `flushSync` (`react-dom`) for the same reason — see Club above for the concrete bug this caught
- No separate Turn/Slot entity; Meeting is the primary scheduling unit
- The Meetings page groups meetings into year tabs (client-side, derived from each `Meeting.date` — no `year` field
  or endpoint of its own), matching how the schedule itself is generated a year at a time. Sorted newest-first
  (leftmost tab = latest year). Defaults to the current calendar year, or the most recent year with any meetings if
  the current year has none yet. Landing on (not just switching to) the current-year tab auto-scrolls the earliest
  meeting dated today-or-later into view (`block: 'center'`) — the latest meeting instead if every meeting that
  year is already in the past. Scrolls once per year selection (a `useRef` guard, not a data-driven effect), so the
  5-second background poll refreshing meeting data doesn't keep re-scrolling the page out from under the reader
- Two icon toggles (`MovieIcon`/`LiveTvIcon`) next to the Meetings page heading show/hide movie picks and episode
  picks independently — there's no separate "series" row to toggle on its own (a meeting only ever has movie picks
  and episode picks; a series' own name is just a grouping label shown above its episodes), so the "series" toggle
  maps to `meeting.episodes`. Movies default on, episodes default off (most members land on this page to check
  movies first; anyone who also follows series can turn episodes back on and it persists). Personal display
  preference, `localStorage`-persisted like `RatingDisplayContext` but plain component state (`MeetingsPage`'s own
  `MEETING_TYPE_FILTERS_KEY`) rather than a shared context. The toggle component itself
  (`components/MediaTypeFilterButtons.tsx`) is shared with the Calendar tab below — both pages show/hide the exact
  same two pick types the exact same way
- The table has its own leading `Date` column rather than a full-width header row per meeting — a meeting's date
  only actually appears once, on the first visible row of its block (first movie row, first episode group's
  series-label row, or a bare episode row in the rare case of no resolved series), with a top border marking where
  a new meeting's block starts; blank on every other row in that block. A meeting with nothing visible (no picks at
  all, or everything filtered out) still gets the old full-width row (`MeetingDropRow` — "Nothing picked
  yet"/"Hidden by filters" messaging), since it's the only row that exists to say so and the only drop target left
  once there's no pick row of its own to double as one
- A pick's title links to that meeting's own detail page (`/meetings/{id}`) rather than IMDB directly — IMDB gets
  its own small icon link right after the title instead, both wired with `stopPropagation` so neither fights the
  row's own drag-and-drop
- A meeting's movies sort by the chooser's own club rotation order (`ClubRepository.listMembers`, the same order the
  rating columns already use) and then alphabetically by title among that member's own picks
  (`MeetingService.loadPicks`'s `movieSortOrder`) — without this, a merged meeting's picks had no guaranteed order at
  all (`ExposedMovieRepository.listByMeeting`/`listByMeetings` had no `ORDER BY`, unlike Episode's own
  season/episode-number ordering), so the same meeting could show its movies in a different order between polls.
  Episode order is untouched (season/episode number is already more meaningful there than title would be)
- A "Calendar" tab (`CalendarPage`, `/clubs/{clubId}/calendar`) is a visual, poster-first alternative to the
  Meetings table — same underlying meeting data and year-tab picker (`useYearTabs`, shared with `MeetingsPage`),
  grouped by calendar month within the selected year instead of table rows, one poster card per pick (so a merged
  meeting's several movies each get their own card). Movie cards use the pick's own poster (see Movie above);
  episode cards fall back to their parent series' poster (an episode has no poster of its own). Uses the same
  `MediaTypeFilterButtons` toggle as the Meetings table, but defaults to movies-only (not movies-and-episodes-both)
  since a mixed poster grid by default is less useful than the table's row-based view
  - The on-screen grid itself (a fixed 120px card, unlike the share image's own dynamically-sized tiles) rebalances
    its row breaks rather than plain CSS `flex-wrap`ping: a month's cards all stay on one row if they fit, and
    otherwise split as evenly as possible across however many rows that takes (7 cards at a 4-per-row width becomes
    4+3, not a lopsided 4+3-vs-5+2 depending on where the wrap happens to land) — `balancedColumns`, driven by a
    `useContainerWidth` hook measuring the grid's own width via `ResizeObserver`. That hook uses a callback ref
    rather than an object ref + mount-effect deliberately: the grid only renders once `meetings` finishes loading
    (behind the page's own `AsyncState`), so an effect with `[]` deps checking `ref.current` once would find it
    still null at the one moment it runs and never attach the observer at all — a callback ref instead fires
    exactly when the element actually mounts, whenever that is.
  - Each month heading has a share icon that renders that month's poster grid, with the "Month Year" label in a
    reserved header band at the top (no club name/branding — just the month) into a 1080x1920 PNG, Instagram
    Stories' own 9:16 aspect ratio, entirely client-side via `<canvas>` (`utils/monthShareImage.ts`). The grid below
    the header sizes itself to the remaining space, same centering rules as before. Uses the Web Share API when
    available (hands the image straight to the phone's OS share sheet — Instagram, Messages, etc.) and falls back
    to a plain file download otherwise. This can only ever produce a downloadable/shareable image, not post
    directly into Instagram's own Stories composer — that needs Instagram's own app/API, out of scope here. The
    outer margin (`PADDING`) stays fixed regardless of poster count; what varies is the *gap between rows* — a
    sparse grid (few rows relative to the available height) grows that gap to soak up leftover vertical space
    instead of leaving it as blank margin, capped (`MAX_ROW_GAP`) so a grid with very few rows (e.g. 2) doesn't
    dump the entire leftover into one absurdly wide gap; whatever the cap leaves on the table becomes symmetric
    top/bottom margin instead. Only falls back to shrinking the tiles themselves if the grid doesn't fit even at
    the base gap. This came out of reviewing real sample exports at a few different poster counts (published as an
    Artifact gallery so they could actually be viewed) — first pass had no row-gap growth at all, so a count
    landing on a short last row (e.g. 8, 3 columns × 3 rows) read sparse; the fix above was tuned by eye against
    the same samples until 4/5/8/10 all looked consistent
  - TMDB's own CDN sends no CORS headers, so a poster loaded directly from `image.tmdb.org` taints the canvas and
    silently breaks `toBlob`/`toDataURL` entirely. Routed instead through a new backend proxy,
    `GET /media-items/image-proxy?url=...` (`routing/mediaitem/MediaItemRoutes.kt`, backed by a new
    `TmdbClient.fetchImageBytes`), which re-serves the same bytes through our own origin — already covered by the
    app's existing global, permissive CORS plugin. Deliberately unauthenticated, unlike the rest of the API (a
    poster is already public content, nothing to gate) but restricted to URLs starting with
    `https://image.tmdb.org/` so it can't become an open arbitrary-URL proxy (an SSRF risk otherwise)
- All three `Tabs` instances in the app (club nav tabs, and both year-tab pickers on Meetings/Calendar) use MUI's
  `scrollable` variant with auto scroll buttons — the default non-scrollable variant has no horizontal
  scroll/swipe support at all once tabs overflow their container, which made tabs past the fold unreachable on a
  narrow phone screen once the club nav grew past what fits (7 tabs as of the Calendar tab above)
- `MeetingDetailPage`'s Swap/Merge actions pick their target meeting through an `Autocomplete` listing every other
  meeting in the club by its date, not a raw meeting-id text box (the original form) — `orderMeetingsByProximity`
  sorts the 4 closest by date (either direction) to the current meeting first, since that's overwhelmingly the
  likely target for a swap/postpone-adjacent merge, then everyone else chronologically. Fetches the club's full
  meeting list once via its own `useAsync`, folded into the page's existing 7.5s poll.

### Key scenarios

| Scenario                             | Model                                                                    |
|--------------------------------------|--------------------------------------------------------------------------|
| Normal week                          | `Meeting(assigned_member=A)` → one movie `chosen_by=A`                   |
| Multiple movies, one person          | Meeting → two movies both `chosen_by=A`                                  |
| Extra pick by another member         | `Meeting(assigned_member=A)` → movies by A and B                         |
| Merged meeting (two turns, one date) | `Meeting(assigned_member=null)` → movies `chosen_by=A` and `chosen_by=B` |
| Swap                                 | Reassign `assigned_member` on two meetings                               |
| Postpone                             | Change `Meeting.date`                                                    |
| Future empty slot                    | Meeting exists with no movies yet                                        |

## Features (v1)

- Schedule view (past and upcoming meetings)
- Movie and series management per meeting
- Ratings + comments entry (mobile-responsive — used on the couch)
- Personal watchlist per member
- Calendar/poster view per month, with a one-tap monthly share image sized for Instagram Stories
- Stats/charts (genres, rating comparisons, etc.)
- CSV importer for existing 2025/2026/2027 data
- Year-at-a-time schedule generation
- No push notifications

## Existing Data

Sample CSVs in `samples/` (local reference data only — not tracked in git):

- `Movie Club - Movies 2025.csv` / `2026.csv` / `2027.csv` — main schedule and ratings
- `Movie Club - Series.csv` — series episodes with watch dates and ratings
- `Movie Club - Reserve.csv` — per-member watchlist backlog

CSV conventions:

- `Choice` column: member initial (e.g. `A`/`B`) who chose the movie — arbitrary and club-configurable, not hardcoded to
  specific members; mapped to a real member id per import via the `mappings` request field
- Blank `When?` inherits the date from the row above
- `IMDB Id` column: the `tt` identifier used for TMDB lookup
- The importer only reads `Choice`, the rating columns, and `IMDB Id` — descriptive columns (title, year, director,
  duration, genre, country) are ignored; TMDB supplies all of that from the IMDB id via the same best-effort refresh
  used elsewhere
- `Movie Club - Series.csv` has one `IMDB Id` per series (not per season/episode) — it's read from the series header
  row only and drives `SeriesService.importSeasonsAndEpisodes`'s full-catalog TMDB import (see the Series → Season →
  Episode section); the column was originally optional and the parser stayed forward-compatible with files that omit
  it (an absent series id just skips-and-warns that series, same as an unmapped `Choice` initial)
- `Movie Club - Series.csv` rows where `Choice` is `Film` mark a standalone companion movie for the current series (e.g.
  a series finale film) — `SeriesCsvParser` parses them into `SeriesBlock.standaloneFilms`, but the importer ignores
  them entirely (no warning, no row created): they're out of scope for the series importer and belong to the movie
  importer instead
- The import endpoint (`POST /clubs/{clubId}/import`) accepts multiple `file` parts in one multipart request — each is
  imported independently against the same `type`/`mappings`, and the resulting `ImportResult`s are merged (counts
  summed, `skipped`/`warnings` concatenated)
