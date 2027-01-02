# movie-club

A web app replacing Google Sheets for a weekly movie club. Supports multiple independent **Clubs** (isolated friend
groups), each with its own members, schedule, watchlist, and history.

- [README.md](README.md): how to run, configure, and deploy the app.
- This file: how the system works and the rules to keep when changing it.

Keep this file accurate. When a change alters behavior described here, update the matching section in the same change.
Prefer names and paths over line numbers or counts, which go stale.

## Tech Stack

| Layer          | Choice                                                                         |
|----------------|--------------------------------------------------------------------------------|
| Frontend       | Vite + React + TypeScript + MUI (SPA, JSON REST API, no SSR)                   |
| Backend        | Ktor (Kotlin), Flyway migrations, Exposed ORM on PostgreSQL 17                 |
| Auth           | Email/password (Argon2id) + JWT + invite-token registration                    |
| Movie metadata | TMDB API (lookup by IMDB `tt` id via `/find`); IMDB ratings from OMDb          |
| Poster storage | TMDB's CDN for movie/series posters; S3 (MinIO locally) for member photos only |

## Development Commands

- Backend tests (needs Docker for Testcontainers): `./gradlew :backend:test`
- Backend format and lint: `./gradlew :backend:ktlintFormat :backend:ktlintCheck`
- Frontend typecheck and build: `npm run build` (runs `tsc -b`, then `vite build`). Never run a bare `tsc --noEmit`:
  this project's solution-style tsconfig makes it check nothing.
- Frontend lint: `npm run lint` (oxlint). The frontend has no automated tests, so build and lint are its checks.
- Frontend format: `npx prettier --no-semi --single-quote --print-width 120 --trailing-comma all <files>`. Don't use
  Prettier's defaults; this repo doesn't use them.
- Full local stack: `docker compose up -d --build backend frontend` (backend on `:8080`, frontend on `:5173`).
- Fast local redeploy, in seconds instead of minutes, because Gradle compiles outside Docker:
  `./gradlew :backend:installDist && docker build --target from-artifact -t movie-club-backend -f backend/Dockerfile .`,
  then `docker compose build frontend && docker compose up -d --no-deps backend frontend`.

## Coding Conventions

Mechanical formatting (indentation, import order, trailing commas, line length) lives in `.editorconfig` and is enforced
by ktlint. This section covers what ktlint can't check.

- **Comments**: write one only where it gives a reader information the code doesn't. Don't restate the code, and don't
  describe history.
- **Don't use `?.let { }` as a null check.** For conditional execution, use `if (x != null) { ... }`. Reserve `?.let`
  for chains that transform a non-null value into a result.
- **Import enum constants and use them unqualified** (`import ...RatingScaleType.QUALITY`, then `QUALITY`). Qualify only
  when the name would clash with another import in the same file.
- **Don't parse strings into enums with `Enum.valueOf`.** It throws on a bad match. Use
  `Enum.entries.find { it.name == input }`, which returns `null`.
- **Extension functions**: don't declare one on a class in the same file as that class, unless it is private or
  file-local, or membership genuinely doesn't fit (for example, it would pull an unwanted dependency into the class).
  If you own the class and the function is part of its public surface, make it a member. Extensions are fine for types
  declared elsewhere, for functions used only in their own file, and for the cases above.
- **Nullable parameters default to `= null`**, in data class constructors and function signatures alike, including the
  trailing parameter. The exception is `@Serializable` request/response DTOs in `routing/`, where a missing default
  changes whether the field can be omitted from JSON. On an interface method implemented elsewhere, put the default on
  the interface only, because Kotlin forbids `override` from redeclaring it. Don't pass `null` explicitly at a call site
  where the parameter already defaults to `null`.
- **One class per file, and the filename matches the class.** ktlint's `standard:filename` rule enforces this.

## Backend Architecture

- **Layout**: `routing/` (HTTP), `service/` (business rules and orchestration), `db/repositories/` (interfaces),
  `db/repositories/dto/` (their `*Row`/`*Dto` classes), `db/repositories/exposed/` (Exposed implementations), and
  `db/migration/` (Flyway). Interfaces keep their original package, so most callers need no import changes.
- **Repositories never depend on other repositories**, even across domains that reference each other (Movie and
  MediaItem, for example). Cross-entity work belongs in the service layer, which composes repositories with
  `TmdbClient` and `OmdbClient`. Each repository maps onto its own tables and stays independently testable.
- **Access scoping**: services scope access by club membership and role. `AdminService` is the one exception, gated by
  the site-admin flag.
- **Repository integration tests** use Testcontainers (`org.testcontainers:testcontainers-postgresql`, version 2.0.5 in
  `backend/build.gradle.kts`). Each test class starts one fresh Postgres container in
  `companion object { init { TestDatabase.startFresh() } }`. The `init` block runs once per class, even though JUnit 4
  creates a new instance per `@Test`. This relies on Gradle running test classes sequentially (the default). Exposed's
  no-arg `transaction {}` uses one process-wide database, so parallel classes would race on it.
- **Batched meeting reads**: `MeetingService.loadPicks(meetings)` serves both `listMeetings` (a whole club) and
  `getMeeting` (a list of one). It uses batched `inList` lookups, each short-circuiting on empty input, so
  `GET /clubs/{clubId}/meetings` runs a fixed number of queries regardless of history. The endpoint runs on every page
  load and every 5-second poll, so don't write a per-meeting loop. A pick must never surface under the wrong meeting;
  `MeetingServiceTest` covers this.
- **Upstream failures**: `TmdbClient` sets `expectSuccess = true` and an `HttpResponseValidator` that maps any non-2xx
  to `UpstreamServiceException` (HTTP 502). Otherwise a bad key or a rate limit would look like "not found", since most
  TMDB DTOs default missing fields to null. A TMDB 401 means the server's key is misconfigured, so it stays separate from
  the app's `UnauthorizedException`. `OmdbClient` does the opposite on purpose: each call is wrapped in
  `runCatching { }.getOrNull()` inside the client, because the IMDB rating is optional and must never block an add or
  refresh.
- **Date and time**: repository interfaces use `kotlin.time.Instant`. `kotlinx.datetime.Instant` isn't interchangeable
  with it in this project's dependency versions. Use `kotlin.time.Clock.now()`. Use `kotlinx.datetime`'s
  `toLocalDateTime(TimeZone)` only to derive a `LocalDate`. Don't use `kotlinx.datetime.Clock`.
- **Auth**: JWTs live 30 days (`TOKEN_LIFETIME_MS` in `service/auth/JwtService.kt`). A token older than 7 days
  (`RENEWAL_THROTTLE_MS`) is silently replaced on its next use, and the replacement comes back in the
  `X-Refreshed-Token` header. Passwords are hashed with Argon2id (`PasswordService`).
- **Local config**: the backend reads configuration only from `System.getenv()`. The `run` task in
  `backend/build.gradle.kts` loads the repo-root `.env` into the `JavaExec` environment. With no `.env` present, that
  step does nothing, which is what Docker Compose and CI need.
- **Metrics**: `GET /metrics` (`plugins/Metrics.kt`) exposes Prometheus metrics through Ktor's `MicrometerMetrics`
  plugin: per-route request counts, status codes, response-time percentiles, and JVM/process metrics. Like `/health`, it
  is unauthenticated. A self-hosted Prometheus and Grafana on the EC2 instance scrapes it (see `infra/README.md`'s Metrics
  section).
- **Audit log**: `AuditLogService` writes to `entity_history` (V35) for reviews, meeting creation, watchlist edits, and
  meeting media changes. Recording is fire-and-forget (`runCatching`), so a logging failure never blocks the operation.
  There is no read endpoint yet.
- **Wrapped**: `GET /clubs/{clubId}/wrapped/{year}?memberId=` (`service/wrapped/`) returns one member's year, and
  `GET /clubs/{clubId}/wrapped` the years that have one. `WrappedService` loads and gates; `WrappedCalculator` is pure and
  holds every rule. The picks are loaded once, without episodes, and ranked by `RankingService.rankPicks`. See Wrapped under
  Domain Model.
- **Dashboard**: `GET /clubs/{clubId}/dashboard` (`DashboardService`) backs the club's stats page: totals, timeline,
  category distribution, duration, a world map, genre comparison, and unanimous picks, with a per-member filter.
  - With a member selected, the movies are the ones they rated, plus their own unrated picks when unrated ones are included.
    Every panel counts the ones they chose out of that total (`55/98`), except quality ratings and reactions, which are their
    own ratings. A panel's summary lines and colors must use the same movies as its bars.
  - A movie can have several countries or genres, so never use the sum of those buckets as a number of movies.
  - A favorite genre needs three rated movies, unless no genre has that many.

## Frontend Conventions

- **Layout**: `api/` (typed client and `types.ts`), `auth/`, `settings/` (localStorage-backed preferences), `hooks/`,
  `layout/` (app and club shells), `pages/`, `components/`, and `utils/` (pure helpers, such as `title.ts`,
  `episode.ts`, and `meetings.ts`). Context providers export components only. Their hooks live in separate modules, such
  as `auth/useAuth.ts` and `settings/useRatingDisplay.ts`.
- **Optimistic writes**: for inline edits (ratings, drag reorders, color and language changes), update local state before
  the PATCH, and roll back only on failure. Use `useAsync`'s `setData`. Rollback must be a compare-and-swap
  (`matchesCurrent`), not a restore of an old snapshot. Two independent PATCHes can race, and a failed save must not
  overwrite a newer one.
- **Refetch without flashing**: `useAsync` exposes `reload` and `silentReload`. `silentReload` refetches without setting
  `loading`, so the page stays mounted and keeps its scroll position and open popovers. Use it for background polls and
  per-edit saves. Use `reload` only for structural changes that add or remove rows.
- **Polling**: `useSmartPolling` pauses while the tab is hidden and fires when it returns. `ClubLayout` polls every
  7.5 seconds, and the Meetings page every 5 seconds. Pages that read rating scales fold the scales' `silentReload` into
  their existing poll callback rather than adding a second timer. Failed background polls are dropped silently, since
  what's on screen is still valid.
- **Immediate-save lists** (rotation, language preferences): update state through React's functional `setState`
  updater, wrapped in `flushSync` from `react-dom`. Without this, two quick actions can compute from the same stale array
  and drop a save.
- **Rendering**: `MeetingRows`, `MovieRow`, and `EpisodeRow` (in `pages/meetingsTable/`) are `React.memo`'d, and their
  callbacks are wrapped in `useCallback`, so new prop identities don't defeat memoization. Helpers that patch a single
  review use `findIndex` and replace only the slots they touch, rather than mapping over the whole club's history.
- **Callback refs**: when an element mounts only after data loads (behind `AsyncState`), an effect with `[]` deps can
  see `ref.current` as `null`. Use a callback ref so the observer attaches exactly when the element mounts.
  `useContainerWidth` does this.
- **Derived state**: don't copy props or fetched data into state inside an effect. Derive it during render, or use the
  "adjust state during render" pattern.
- **Drag and drop**: `@dnd-kit` everywhere. Drag handles are a dedicated icon column, not the whole row. Each Watchlist
  member section has its own `DndContext`, so cards can't cross sections.
- **Dark mode**: read it through `useResolvedColorMode`. `useColorScheme().mode` is `'system'` until the viewer picks one.
- **Tabs**: every `Tabs` uses the `scrollable` variant with auto scroll buttons. The default variant can't scroll on a
  narrow phone, which leaves later tabs unreachable.
- **TextField keys**: `TextField` forwards `onKeyDown` to its wrapper. Put key handlers in `slotProps.htmlInput`.

## Domain Model

### Club

- An isolated group with N members. Each member has a role, and a club has at least one admin.
- Has a rotation order (an ordered member list), used only when generating the schedule. Edited through
  `PUT /clubs/{clubId}/rotation`.
- Has two configurable rating scales, quality and sentiment (see RatingScale). The defaults are seeded at club creation.
  Quality: Excepcional!, Muito bom, Bom, Regular, Ruim, Horrível. Sentiment: Adorei, Gostei!, Ambivalente, Indiferente,
  Desgostei, Detestei.
- **Language preferences**: `preferred_languages` (ranked) and `ignored_languages` (unordered), both ISO 639-1 codes,
  admin-only (`PATCH /clubs/{clubId}/language-preferences`). They drive title resolution (see Movie). An entry can be a
  bare language (`pt`) or region-qualified (`pt-BR`, `pt-PT`). A bare entry matches any region. A qualified entry matches
  only its region of a translation. The UI validates codes with `utils/language.ts` (built on `Intl.DisplayNames`) and
  rejects unknown codes before saving.
- **Public visibility** (V33): a club can be `is_publicly_viewable` (admin-only). Each member opts in separately with
  `reviews_public` and `watchlist_public`. Anonymous readers see the club, and within it only what members have opted
  into. `ClubService.readScope(clubId, viewerId)` returns a `ReadScope` (`canSeeReviewsOf`, `canSeeRatingsOf`,
  `canSeeWatchlistOf`), and every read path goes through it. The public UI lives under `/public/...`.

### Member

- Signs in with email and password. Accounts are created only through invite tokens.
- Belongs to one or more clubs, each with a role.
- **Color**: `club_members.color`, because it is per-club identity. Auto-assigned from the 8-color `MEMBER_COLOR_PALETTE`
  (`ClubService.kt`) by rotation order when the member joins. The member or any club admin can edit it
  (`PATCH /clubs/{clubId}/members/{memberId}/color`). It colors the chosen-by badge on the Meetings table.
- **Photo**: `members.photo_s3_key`, global, because a photo is identity rather than club styling. Only the member can
  upload it (`POST /members/{memberId}/photo`; multipart, jpeg/png/webp, 5 MB cap). Stored at
  `member-photos/{memberId}/{random}`. The URL is computed at read time by `S3StorageClient.publicUrlFor`, so the bucket
  or CDN can change without touching data. The viewer's avatar in the nav bar opens the uploader (`OwnPhotoUploader`).
  Showing photos instead of colored initials is a personal toggle (`useMemberPhotos`, localStorage), off by default. A
  broken image falls back to initials automatically.
- **Site admin**: `members.is_site_admin` is the only non-club-scoped permission. There is no UI or endpoint to grant
  it. Migration V23 set it on the earliest account. `AdminService.requireSiteAdmin` gates `/admin/*`. The Admin page
  (`/admin`) lists every user and `MediaItem` site-wide, read-only, and its nav link is hidden from everyone else. The
  backend is the real enforcement.
- **Profile**: `GET /members/{memberId}/profile` (`ProfileService`) returns the member's four top-ranked movies. It is
  visible to the member and to anyone who shares a club with them. It has no UI of its own; the dashboard's member cards
  show the same data.

### Meeting

- An event with a date. Optional `assigned_member` (whose round-robin slot it is). Null for a shared or merged meeting.
- Owns movie picks and episode assignments.
- Can be merged (movies and episodes move, the empty meeting is deleted), swapped (assigned members trade), postponed (the date
  changes), or split.

### MediaItem

- The universal handle for anything from TMDB. Columns: `type` (MOVIE, SERIES, or EPISODE), `tmdb_id`, `imdb_id`
  (unique), `title`, `year`, `poster_url` (a TMDB CDN URL), and the IMDB rating from OMDb.
- Created **only** from a successful TMDB lookup, never from freeform input. Nothing may reference a MediaItem that TMDB
  couldn't derive.
- Movie and Series catalog rows each carry a `media_item_id`, set synchronously when the item is first added. An Episode
  gets one only when `EpisodeService.refreshMetadata` runs, so `EpisodeResponse.mediaItemId` is nullable.
- **IMDB rating** is the only rating source. TMDB's `vote_average` has been removed, so the UI shows a bare number
  (`8.7`) with no source label. A row without a rating shows none.
- **Refresh**: `POST /media-items/{mediaItemId}/refresh-metadata` refreshes Movie and Series, dispatching on the item's
  type. It isn't club-checked, because a MediaItem is global, and it's gated by plain `auth-jwt`, like
  `GET /movies/search`. Episodes keep `POST /episodes/{episodeId}/refresh-metadata`, because a never-refreshed episode
  has no `mediaItemId` to address. The frontend uses that route for episodes and the consolidated one for Movie and
  Series. `POST /admin/metadata-refresh` runs the nightly sweep on demand and returns its result synchronously.
- **Nightly sweep** (`MetadataRefreshJob`, 04:00 UTC, an in-process coroutine loop, an hour after the 03:00 DB backup):
  - Budget: 20% of the combined Movie, Series, and Episode count, recomputed each run. Each refresh is spaced by
    `callDelay` (3 s). The budget fits OMDb's free tier of 1,000 requests a day, which every caller shares.
  - Priority: unreleased rows last, then rows with no rating, then the oldest-fetched first. A row fetched within the
    last 14 days is skipped, unless it was released within the last 4 months.
  - Watchlist-only items (a Watchlist entry with no catalog row) are included through `findWatchlistOnlyCandidates`, so
    a backlog gets fixed even if nobody opens the Watchlist.
  - Best-effort: one failing candidate never stops the run.

### Person

- A director (Movie or Episode) or creator (Series), normalized into `people`: `name`, `imdb_id` (unique when set), and
  `tmdb_id` (unique when set). `PersonRepository.findOrCreate` is the only write path.
- Dedupe prefers `tmdb_id`. TMDB credits always include it, so a person gets one row from the first reference.
- `Movies` and `Episodes` carry `director_person_id`, and `Series` carries `creator_person_id`. Each repository left-joins
  `people` to rebuild `director`, `directorImdbId`, and `creator`, so the API shape is unchanged.
- The director's IMDB id comes from a best-effort `/person/{id}/external_ids` call and never blocks a save. Creators skip
  that lookup, since nothing reads a creator's IMDB id yet.

### Movie

- **Two levels**: a global catalog row in `Movies` (deduplicated by `imdb_id`, shared by every club), and a per-meeting
  pick row in `MeetingMovies` (`chosen_by`, `custom_title`, `display_title_preference`, `display_language_code`,
  `watch_link`). Routes use the pick's id. The catalog row is internal.
- **Adding**: any member can add a movie to any meeting, by IMDB URL or id, or by TMDB id from a title search
  (`GET /movies/search`). Both paths resolve through TMDB. An existing catalog row is reused without refetching. A
  `(meeting, movie)` unique constraint rejects duplicates within a meeting. The same movie can be picked again in another
  meeting, and its review is shared across those picks.
- **Cached TMDB metadata** on the catalog row: `original_title`, `original_language`, `translations` (from TMDB's
  `/translations`, with empty entries dropped), year, director, runtime, genre, `origin_country`,
  `production_countries`, `director_imdb_id` (best-effort, used to link the director's name), the OMDb IMDB rating,
  `poster_url` (via the linked MediaItem), and `metadata_fetched_at`. Refreshing one pick refreshes the shared catalog
  row for every pick of that movie.
- **Title resolution** (`resolveTitle` in `frontend/src/utils/title.ts`, client-side), in order:
  1. `CUSTOM` with a custom title: use it.
  2. If the original's language isn't in `ignored_languages` (or is unknown): use the original.
  3. If `LANGUAGE` is set and a translation matches `display_language_code`: use it.
  4. Otherwise try `preferred_languages` in rank order. The first match wins, and a region-qualified entry must match its
     region.
  5. Otherwise use the original.

  `ENGLISH` is not a preference. `LANGUAGE` with `display_language_code` covers it.
- **Where to watch**: `watch_link` is per pick, not global. It is free text: a web page, a magnet link, or a service's name.
  Only members get it: `ReadScope.canSeeWatchLinks` blanks it for anonymous viewers, because a link can point to a private
  file. Saving a blank one clears it.
- **Ratings**: each member can give one quality and one sentiment rating, both optional, plus a comment. Reviews are keyed
  to the global movie (`member_movie_reviews.movie_id`, V34), so every pick of a movie, across meetings and clubs, shares
  one review per member. A rewatch updates that review. `PUT /movies/{id}/review` writes quality, sentiment, and comment
  together. `PATCH .../review/quality` and `.../review/sentiment` each touch one field. Both repository writes are atomic
  `upsert`s, so two independent first-time PATCHes can't race into a duplicate insert. Episodes have the same split.
  Series and seasons don't, because the UI doesn't rate them inline.
- **Moving a pick**: `PATCH /movies/{movieId}` with `meetingId` moves the same `MeetingMovies` row to another meeting in
  the same club, keeping its reviews, custom title, and watch link. The target must not already have the movie.
- **Deleting a pick** removes only that meeting's pick. The catalog row and other clubs' picks are untouched.
- **Personal ranking** (`personal_rank_movies`, V36, per member per club): a member's own order of the movies they've
  rated.
  - Only manually placed rows are stored, at positions `0..k-1`.
  - Rated but unplaced movies follow, ordered by an estimate of quality × sentiment. Each option's score is
    `1 − rank/(count−1)`, and a missing option counts as 0.5.
  - Unrated movies never appear.
  - Visibility follows `ReadScope.canSeeRatingsOf`.
  - `RankingService` owns the logic. `GET /clubs/{clubId}/members/{memberId}/ranking/movies` returns the list, and
    `PATCH /clubs/{clubId}/ranking/movies/{movieId}` takes a 0-based target position. The position is clamped to the
    list's bounds, and an unrated movie is rejected.
  - Dashboard cards (`MemberProfileCard`) show the top four placed movies and the lowest placed pick. The profile
    endpoint returns the same placed list.
- **Movies only**: a movie in a meeting can move to a member's Watchlist and back, and a Watchlist movie can be scheduled
  onto a meeting. Meeting-to-Watchlist is the frontend composing an add and then a delete, so a rejected add leaves the
  pick in place. Watchlist-to-meeting is one atomic call, `POST /meetings/{meetingId}/movies` with
  `fromWatchlistEntryId` (`WatchlistService.moveEntryToMeeting`). Any club member can do it, even from someone else's
  Watchlist, because a split composition would add the movie and then fail the owner-only delete.
- **No standalone search-and-add page.** Search happens from a meeting's Add toggle or the Watchlist's add form. The
  list of followed series (`/clubs/{clubId}/series`) still has an add form, but no tab. Only the series page links
  to it.
- **Add forms**: a meeting's Add button opens a menu, and each choice its own dialog. The "Up next" episode chips stay
  visible.
- **Add episodes dialog** (`AddEpisodesDialog`): pick any series, then tick episodes of one or more seasons.
  - Before anything is typed, it offers series under headings: underway (`GET /clubs/{clubId}/series/underway`: started,
    with regular episodes left, the last scheduled first), the viewer's watchlist, everyone else's, then the club's others.
  - `POST /series/load-episodes` returns a series' episodes without following it. It imports them only if there are none
    yet, or when the dialog's Refresh button asks for new ones.
  - `POST /meetings/{meetingId}/episodes` adds them all at once, and follows the series if the club didn't yet. The dialog
    asks who chose the series only in that case. A Watchlist entry stays.
  - It opens on the first season with an episode the club hasn't scheduled. "Select all" ticks only those.

### Series → Season → Episode

- A parallel track to movies, and it can share meeting dates.
- **Global catalog**: Series, Season, and Episode are all global. They're deduplicated by `imdb_id` (Series),
  `(series, number)` (Season), and `(season, number)` (Episode), and shared across clubs. Only the club's follow is
  per club (`chosen_by`, `custom_title`, `display_title_preference`, `display_language_code` on `ClubSeries`). A club
  follows each series once (`(club, series)` unique).
- **Episode scheduling** is a join, so different clubs can schedule the same episode at different meetings. Moving an
  episode is `unassignFromMeeting` followed by `assignToMeeting`, because the join has no fields to preserve.
- **Ratings** are per member per global entity: one rating for a series, season, or episode, whichever club it was
  watched through. Series, Season, and Episode assume watch-once, linear progression. Movies are also one review per
  member per global movie, but a movie can be rewatched and picked again.
- **Series metadata**: `original_title`, `original_language`, `translations`, year, genre, `origin_country`,
  `production_countries`, the OMDb IMDB rating, creator, poster, `metadata_fetched_at`, and `status` (TMDB's "Ended",
  "Canceled", and so on, used for up-next suggestions). There is no director or runtime at series level. Title
  resolution is the same as for movies, using the club's `ClubSeries` fields.
- **Adding a series** (by IMDB URL or TMDB id) runs `importSeasonsAndEpisodes` best-effort, so seasons and episodes
  appear immediately. A transient failure can leave the catalog incomplete, and nothing retries automatically.
  `POST /clubs/{clubId}/series/{seriesId}/import-seasons` is the recovery path, behind a "Refresh seasons/episodes"
  button. It is idempotent. Imports of one series run one at a time.
- **Numbering**: `importSeasonsAndEpisodes` treats OMDb's (IMDB's) numbering as authoritative, because some TMDB entries
  number by broadcast order (Cowboy Bebop, for example). Each TMDB episode is matched to an OMDb one by title similarity
  (`episodeTitleSimilarity`). A confident match takes OMDb's number. Otherwise TMDB's number is used.
  - "Already exists" is checked against a snapshot of the episodes present before the run began. Checking against
    episodes created earlier in the same run would wrongly merge two-part episodes such as "Jupiter Jazz (1)" and "(2)".
  - `(season, number)` collisions are tracked live across the run, because that is a real database constraint.
- **Episode metadata**: `air_date`, `overview`, `runtime`, director (a `people` row), `imdb_id` (from `external_ids`,
  requested with the episode fetch), `imdb_rating` (OMDb, via `imdb_id`), and `metadata_fetched_at`. Episodes have no
  poster or title of their own beyond a user-entered title. The meetings table shows the episode's own rating or
  nothing, never the series rating.
- **Episode codes**: rows show `S#E#`. `Episode` has only `seasonId`, so season numbers come from `GET /seasons/{seasonId}`
  through the shared `useSeasonNumbers` hook. `episodeCode()` (`utils/episode.ts`) falls back to `E#` while loading, and
  zero-pads to the widest number in view. Season width comes from `GET /seasons/{seasonId}/siblings`, and episode width
  from that season's own list.
- **Up next**: `GET /clubs/{clubId}/episodes/next-suggestions` suggests, for each followed series, the earliest unscheduled
  episode for this club, with specials (season 0) after everything else. Series with nothing left are omitted. A series
  whose `status` says it's no longer running is skipped, unless the club is watchlisting it. A series with no `status` yet
  counts as running.

### WatchlistEntry

- Personal to a member within a club, and visible to all club members. Any club member can add to any member's list, via
  the optional `memberId` on `POST /clubs/{clubId}/watchlist`.
- References a **MediaItem** (movie or series). Entries are added by TMDB search only. `(club, member, media_item)` is
  unique.
- Adding a series imports its seasons and episodes in the background (`SeriesService.importCatalogEpisodes`), without
  following it. A failed import is only logged. Following the series imports again.
- **Position** is one mixed list per member (movies and series together), scoped to `(club, member)`. A card moves to any
  index with `PATCH /watchlist/{id}` (`{ position }`, 0-based, clamped). Every sibling between the old and new positions
  shifts in the same call. Any club member can reorder any list, but only the owner can delete an entry
  (`requireOwnedEntry`). Reordering is optimistic, with a rollback on failure.
- **Titles**: entries resolve their title through the same `resolveTitle` as picks, using the catalog row's
  `original_language` and `translations`. Entries have no per-entry title overrides. A Watchlist add always creates the
  catalog row too (`findOrCreateCatalogMediaItem`), so title resolution works for entries that were never picked.
  Entries added before that change are backfilled on read (`enrichCatalogTitles`, concurrent and best-effort) and by the
  nightly sweep.
- **Layout**: `WatchlistPage` shows one section per member: the viewer first, then the rest in rotation order. Each
  section is a CSS grid of poster cards (`repeat(auto-fill, minmax(150px, 1fr))`), not a board of columns.
- **Card titles** are transparent text over the poster, so the browser's find still matches them. They show only when there's
  no poster. Don't hide them with `display` or `visibility`, which would take them out of the search.
- **Notes**: entries have no free-text field.
- **Add form**: one form inside the viewer's own section, with a Movie/Series toggle that picks the search autocomplete.
- **Target-meeting picker** (for scheduling a Watchlist movie): `MoveToMeetingDialog`, a `MonthCalendar` opened on the
  current month, where only days with a meeting can be picked.
- **Scheduling a series** (`ScheduleSeriesDialog`): spreads one season over the club's meetings, a few episodes per meeting,
  with a preview to adjust before saving. `planMeetings` (`pages/watchlist/episodePlan.ts`) holds the rules.
  - It opens on the first season with an unscheduled episode. Specials are a season of their own, the last one. Episodes the
    club already scheduled are left out. It starts on the first coming meeting after the ones that already have earlier
    episodes, or on the last of those when none comes after.
  - Best effort: when the meetings run out, the rest stays unscheduled, and the preview lists it. It never blocks saving.
  - Changing one meeting's date moves the later ones with it, so the episodes stay in order. Any episode can be left out,
    and the rest close the gap.
  - Dragging an episode to another meeting moves only that one. From then on the arrangement is fixed: nothing closes gaps,
    and a meeting can end up empty. Changing the season or the episodes per meeting splits them evenly again.
  - `POST /watchlist/{entryId}/schedule` saves every meeting or none, and follows the series if the club didn't yet. Any club
    member can do it. The entry is deleted only when nothing of the series is left to schedule, specials included.

### RatingScale

- Two per club (quality and sentiment). Each is an ordered list of options. Every option has a required hex `color` and
  an optional `emoji`. Position `0` is the best option.
- **Admin edits**: rename, recolor, reorder (`PUT .../rating-scales/{scaleId}/order`), add, and delete. Deleting an option
  requires naming a replacement in the same scale (`?reassignToOptionId=`). `ClubService.deleteRatingOption` reassigns
  reviews across movies, series, seasons, and episodes before the delete. The last remaining option can't be deleted.
  Survivors are renumbered to `0..N-1` immediately, through `assignContiguousPositions`, because rank display and "next
  position" assume no gaps.
- **Color picking**: every user color choice uses `PastelColorPicker`, a hue slider at fixed pastel saturation and
  lightness, so every color it produces is pastel. Stored values are still hex. Seeded palettes aren't all pastel (quality
  mixes pastel and solid), and they aren't rewritten. Chip text is white or dark, chosen by luminance (`utils/color.ts`).
- **Inline rating box** (`InlineRatingEditor`, Meetings table): a gradient box that blends the quality and sentiment
  colors around the midpoint, with a blend percent of 0–50%. The fill content is a personal setting, stored in
  localStorage through `useRatingDisplay`: `Number` (rank digit), `Description` (full label), `Initials` (first letter),
  or `No text`. Every option is always available, so screen width doesn't choose for the reader.
  - A missing rating renders as transparent with no text. Fill color only ever means a rating that was given.
  - The blend band is drawn only when both ratings are set.
  - The dashed club-colored outline stays until both are set, so a half-rated box still looks clickable.
  - The tooltip lists each scale with a dot in the option's color, or "Not rated."
  - Width comes from the widest content the scale can produce (digits for `Number`, the longest label for
    `Description`), in `ch` units so it scales with font size. Every cell computes the same width.
- **Saving**: optimistic, as described under Frontend Conventions. The save is the only request. The 5-second poll
  reconciles other members' changes.

### Wrapped

- A full-screen, tap-through story of one member's year, at `/clubs/:clubId/wrapped/:year?member=`. It is computed on
  every read, so changing an old rating changes an old Wrapped.
- **Access**: any member can open another member's. Guests can too in a public club, by link or from the Dashboard, but only
  for members with `reviews_public`. `WrappedService` drops reviews outside the viewer's `ReadScope` before anything is
  worked out, so a private member never shows up in somebody else's comparisons. `WrappedPage` keeps `?member=` in the
  address, so a shared link always opens the same person's. A year opens the day after its last meeting.
- **What counts**: movies only, and only those the member rated. The page asks about unrated ones before it starts.
- **Scores**: `RatingScores` maps each scale onto 0..1, best first, so clubs with different scale sizes work. "Liked" is
  the top third of the sentiment scale and "disliked" the bottom third.
- **Response**: `movies` has every film the other sections point to by id, and `watched` the member's rating of each. Don't
  repeat either elsewhere. Translations aren't in it: `WrappedPage` fetches them per film through `translationsCache`, only
  for titles that need one. Switching member or year refetches only the stats.
- **Images load first**: `StoryLoader` renders every scene and panel once, unseen, to collect the image URLs at the sizes
  they use, and starts the story when all have loaded. After six seconds it offers to start without the rest. Meanwhile the
  player is already on screen with a spinner on its stage, so member and year switches don't move anything around it.
- **Missing data**: a section without enough data is null, and `buildScenes` leaves its scene out. Only the opening and
  the totals always show.
- **Top and bottom five**: only movies the member placed in their ranking by hand, never the estimated ones. Under
  ten placed movies, the top and the bottom get half each, and the first of the two slides scolds the member for it. With
  none placed, `UnrankedScene` takes the place of both.
- **Genre colors**: a genre's bubble goes from grey to a member's color the more it is theirs, measured against how many
  movies each member picked (`GenreCount.lean`, `genreColor.ts`). It can be another member's color.
- **Splits**: ties go to the member's own picks, so the two sides of one disagreement open on different movies. The two
  divide slides show films picked by different people whenever each has one with a wide enough gap.
- **Personality**: `WrappedCalculator.personality()` tries the types in order, and the first that fits wins. All or Nothing
  and The Superfan are meant to be rare. The ones next to them (Yes or No, The Enthusiast) take whoever only just misses.
- **Don't describe a trend in reactions across years.** The best sentiment option was barely used before 2026, so a trend
  would mostly show that people started using it. The sentiment panel puts the years side by side, without saying so.
- **Player** (`components/wrapped/StoryPlayer.tsx`): phone portrait is the design target. Wider windows get a 9:16 stage
  with side buttons, and from 1100 px a member switcher and each scene's `details` panel.
  - Scenes are sized with `u()` (stage units, 100 wide by 178 tall), never pixels. `FitBox` scales a scene's picture down
    when a long title leaves too little room.
  - Text that only just fits on one line should always take two, so a longer name or number doesn't change the layout.
    `SceneFrame` does this for kickers. Elsewhere, put the break in by hand.
  - Text that comes from the data must not change the size of the picture next to it. `SceneFrame` gives the small line the
    height of two, and `isVariable` fits a name or title into one fixed height. Closing lines and captions reserve their
    longest form. Share images do the same (`HEADLINE_HEIGHT`, `minLines`, `hidden`).
  - The progress bar's CSS animation is the only clock. Its `animationend` moves the story on, so pausing the animation
    pauses the story. Reduced motion turns auto-advance off.
- **Ending**: the movie wall waits for a tap. `WrappedPage` then adds `ClosingScene` (watch again, save every
  share image as one PDF, other members' Wrappeds, other years), which has no share image of its own.
- **Movie wall** (`layoutWall` in `movieWall.ts`, used by both the slide and its share image): always a full grid of posters of
  one size, with the year in place of some of them, or in a row or column between two grids. `wallGrid.ts` has the geometry and
  its limits, `wallYear.ts` places the year, and `movieWall.ts` scores every candidate. Don't add rules for a given number of
  films.
  - Up to 4 posters in a row have gaps between them. More go edge to edge, unless the gaps would leave the bottom empty or the
    posters can't reach the sides. A border at only the sides looks like a mistake, so then the space goes around every poster.
  - A poster loses at most 7% of its height, more at the top than at the bottom (`CUT_AT_TOP`), or 10% of its width.
  - Larger posters matter more than a larger year, as long as the year stays readable. The year reads left to right and top to
    bottom, and goes where it's best centred.
  - The top stays clear: at least 220 px in the share image for Instagram's header, and the player's bar on the slide.
  - Both glows are the same purple, because the wall splits the background into pieces that should match.
- **Adding a scene**: a component in `components/wrapped/scenes/`, plus an entry in `buildScenes.tsx` with its `details`
  and `share` card.
- **Details panels** (desktop only) show what the slide leaves out. Build them from `components/wrapped/details/`: `BarList`,
  `ShareStack`, `MovieList`, `PosterRow`, `SplitList`, `ScaleLadders`, and `Section` with `YearRows` for earlier years. They
  are sized in pixels, not `u()`, and have to work from about 260 px wide. The story pauses while the pointer is over the
  panel.
- **Earlier years** in the panels come from `history`, one `YearSummary` per earlier year the member rated movies in.
- **Tooltips** in the panels (`Hint`) are for what a chart draws but doesn't write out. Don't repeat a printed value in one.
- **Share images** should look like their slide, not like a summary of it. A `ShareCard` is a headline, a stack of
  `ShareBlock`s, and an optional backdrop. `renderShareCard` lays the blocks out, `shareBlocks.ts` draws the general ones,
  and `sharePictures.ts` the ones that repeat a slide's picture. Geometry that both sides need lives in its own module
  (`eraTimeline.ts`, `moodLine.ts`, `posterGrid.ts`, `movieWall.ts`, `stamps.ts`, `crack.ts`, `emojiBurst.ts`,
  `directorSpread.ts`),
  so change it there.
- **Photos in share images** are drawn on a canvas, so the photo bucket needs its CORS rule (`infra/s3_photos.tf`).
  Without it, they show initials.
- **Entry points**: a banner on Meetings until 15 January (`WrappedBanner`; closing it is remembered in
  localStorage per member, club, and year; never for guests), and a Dashboard button
  for each finished year in the chosen period. Inside a Wrapped, `YearSwitcher` (desktop) and the closing slide lead to the
  other years.

## Schedule Model

- The schedule is generated a year at a time, at year end, for the coming year.
- Each meeting has an optional `assigned_member` from the rotation. Swapping, merging, and postponing change those fields.
- Meeting sections use year tabs derived from `Meeting.date` (there is no year field). The newest year is first. It
  defaults to the current year, or to the latest year with meetings. Landing on the current year scrolls to the next
  upcoming meeting, or to the last one if the year is over. That scroll happens once per selection, so polling doesn't
  keep moving the page.
- **Meetings table**:
  - Two toggles (`MediaTypeFilterButtons`) show or hide movies and episodes. Movies default on, episodes off. The choice
    persists in localStorage. The Calendar tab uses the same component, with movies only by default.
  - A leading Date column shows a meeting's date once, on its first visible row. A top border starts each meeting's block.
  - A meeting with nothing visible still gets a row ("Nothing picked yet" or "Hidden by filters"), which is also its drop
    target.
  - A pick's title links to `/meetings/{id}`. A separate icon links to IMDB. Both stop propagation so they don't start a
    drag.
  - Movies sort by the chooser's rotation order, then alphabetically. Episodes come one series at a time, in season and
    episode order, never by air date, which can disagree with the numbering.
  - Drag and drop moves a movie or episode to another meeting's block.
- **Meeting detail**: the date is the heading, between links to the previous and next meetings, which show only their dates
  (without the year on phones). "All meetings" goes back to the club. Empty sections are hidden. Only a meeting without
  picks can be deleted.
  - Movies and series share `PickCard`, so they look and expand alike: a small poster with a summary, or the full poster with
    labelled `Fact`s and an action row. Change the layout there, not in one of them. Cards start expanded when they're wide
    enough, and the expanded poster shrinks on narrow screens rather than stacking.
  - Episodes are grouped into one `SeriesBlock` per series, with everyone's ratings on each episode's line, next to the
    poster when there's room. An expanded `EpisodeItem` shows the same things as an expanded movie, without the episode's
    summary. Episodes start expanded when their card does. They come from the meeting itself, so ratings are patched into
    it with `patchEpisodeReview`, as on the Meetings page.
  - A series' card links to its series page, which has the seasons and the series' own ratings.
  - Move, swap, and merge share one `MonthCalendar` (`RescheduleDialog`), opened on the meeting's own date. Move to a free
    day changes the date. Move to a day with another meeting merges this one into it, and the page follows. A day with
    another meeting also enables Swap (unless both have the same turn) and "Merge from", which brings its picks here and
    deletes it.
- **Calendar tab** (`/clubs/{clubId}/calendar`): a poster-first view. It shares the year tabs and toggles with the Meetings
  table. Cards are grouped by month, one card per movie pick. A meeting's episodes of one series share a card, with the
  series' poster and the number of episodes. Its badges use each member's average rating of those episodes.
  - Rows balance across the width (`balancedColumns`, measured with a `ResizeObserver`). For example, 7 cards at 4 per
    row become 4+3.
  - **Share image**: a month's share icon renders its poster grid into a 1080×1920 PNG (Instagram Stories' 9:16) on a
    `<canvas>`, using `utils/monthShareImage.ts`. It uses the Web Share API when available and falls back to a download.
    It can't post to Instagram directly. A series appears once per month in it, however many meetings it took, with the
    viewer's average rating of that month's episodes.
  - The row gap grows when there are few rows, capped at `MAX_ROW_GAP`. Leftover space becomes top and bottom margin.
    Tiles shrink only if the grid doesn't fit at the base gap.
  - TMDB's CDN sends no CORS headers, which would taint the canvas. Posters are fetched through
    `GET /media-items/image-proxy?url=...`. It needs no auth, but it accepts only `https://image.tmdb.org/` URLs, so it
    can't become an open proxy.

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

## Features

- Schedule views: a meetings table with inline ratings, and a poster calendar with a monthly share image
- Movie and series management per meeting, with title resolution by language preference
- Personal watchlist per member, with drag-and-drop ordering
- Personal movie ranking, with dashboard cards for each member
- Club stats dashboard, with a per-member filter
- Yearly Wrapped story for each member, with shareable images
- Public read-only view, opted into per club and per member
- Metadata refresh: nightly sweep, plus manual refresh per item
- Year-at-a-time schedule generation
- No push notifications
