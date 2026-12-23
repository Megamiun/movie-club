# movie-club

A web app replacing Google Sheets for a weekly movie club. Supports multiple independent **Clubs** (isolated friend
groups), each with its own members, schedule, watchlist, and history. [README.md](README.md) covers running the app;
this file describes how it works and the rules to keep.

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
- Backend formatting and lint: `./gradlew :backend:ktlintFormat :backend:ktlintCheck`
- Frontend typecheck and build: `npm run build` (runs `tsc -b`, then `vite build`). Never use bare `tsc --noEmit`,
  which checks nothing in this project's solution-style tsconfig.
- Frontend lint: `npm run lint` (oxlint)
- Frontend formatting: `npx prettier --no-semi --single-quote --print-width 120 --trailing-comma all <files>`. Don't run
  Prettier with its defaults; this repo doesn't use them.
- Full local stack: `docker compose up -d --build backend frontend` (backend on `:8080`, frontend on `:5173`)

## Coding Conventions

Mechanical formatting (indentation, import order, trailing commas, line length) lives in `.editorconfig`, enforced by
ktlint. This section covers conventions ktlint can't check.

- **Comments**: write them only where they carry information a reader can't get from the code. Remove comments that
  restate the code or describe history.
- **Don't use `?.let { }` as a null check.** For conditional execution, use `if (x != null) { ... }`. Reserve `?.let` for
  chains that transform the non-null value into a result.
- **Import enum constants and reference them unqualified** (`import ...RatingScaleType.QUALITY`, then `QUALITY`). Fall
  back to the qualified form only when the name would clash with another import in the same file.
- **Don't parse strings into enums with `Enum.valueOf`.** It throws on a bad match. Use
  `Enum.entries.find { it.name == input }`, which returns `null` instead.
- **Extension functions**: don't declare one on a class in the same file as that class unless it's private/file-local
  or membership genuinely doesn't fit (for example, it would pull an unwanted dependency into the class). If you own the
  class and the function is part of its public surface, make it a member. Extensions are fine for types declared
  elsewhere, for functions only called within their own file, and for the cases above.
- **Every nullable parameter gets a `= null` default**, in data class constructors and function signatures alike,
  including the trailing parameter. The exception is `@Serializable` request/response DTOs in `routing/`, where a missing
  default changes whether the field can be omitted from JSON. On interface methods implemented elsewhere, put the default
  on the interface only, because Kotlin forbids `override` from redeclaring it. Don't pass `null` explicitly at a call
  site where the parameter already defaults to `null`.
- **One class per file, and the filename matches the class.** ktlint's `standard:filename` rule enforces this.

## Backend Architecture

- **Repository layout**: each domain's repository is split across three packages. `db.repositories` holds the interface
  only, `db.repositories.dto` holds its `*Row`/`*Dto` data classes, and `db.repositories.exposed` holds the
  `Exposed*Repository` implementation. The interface keeps its original package, so most callers need no import changes.
- **Repositories never depend on other repositories**, even across domains that reference each other (Movie and
  MediaItem, for example). Cross-entity orchestration happens in the service layer, which composes repositories plus
  `TmdbClient`/`OmdbClient`. Each repository stays a simple, independently testable mapping onto its own tables.
- **Access scoping**: services scope access by club membership and role. `AdminService` is the one exception, gated by
  the site-admin flag.
- **Repository integration tests** use Testcontainers (`org.testcontainers:postgresql`, pinned to 1.21.4, because the
  artifact isn't published for the 2.x line). Each test class gets one fresh Postgres container through
  `companion object { init { TestDatabase.startFresh() } }`. The `init` block runs once per class even though JUnit4
  creates a new instance per `@Test`. This relies on Gradle running test classes sequentially. Exposed's no-arg
  `transaction {}` uses one process-wide "current" database, so parallel classes would race on it.
- **Batched meeting reads**: `MeetingService.loadPicks(meetings)` serves both `listMeetings` (a whole club) and
  `getMeeting` (a list of one). It composes batched `inList` lookups, each short-circuiting on an empty input, so
  `GET /clubs/{clubId}/meetings` costs a fixed ~6 queries regardless of history. This matters because the endpoint runs on
  every page load and every 5-second poll. Don't write a per-meeting loop. A pick must never surface under the wrong
  meeting; `MeetingServiceTest` covers this.
- **Upstream failures**: `TmdbClient` sets `expectSuccess = true` and an `HttpResponseValidator` that maps any non-2xx
  to `UpstreamServiceException` (HTTP 502). This keeps a bad key or rate limit from looking like "not found," since most
  TMDB DTOs default missing fields to null. A TMDB 401 means the server's key is misconfigured, so it's kept separate from
  the app's `UnauthorizedException`. `OmdbClient` does the opposite on purpose: every call is wrapped in
  `runCatching { }.getOrNull()` inside the client itself, because an IMDB rating is optional and must never block an add
  or refresh.
- **Date and time**: repository interfaces use `kotlin.time.Instant`. `kotlinx.datetime.Instant` isn't interchangeable
  with it in this project's dependency versions. Use `kotlin.time.Clock.now()`. Reach for `kotlinx.datetime`'s
  `toLocalDateTime(TimeZone)` only to derive a `LocalDate`. Don't use `kotlinx.datetime.Clock`.
- **Auth**: JWTs live 30 days (`TOKEN_LIFETIME_MS` in `service/auth/JwtService.kt`). A token older than 7 days is
  silently replaced on its next use, and the replacement comes back in the `X-Refreshed-Token` header. Passwords are
  hashed with Argon2id (`PasswordService`).
- **Local config**: `backend/build.gradle.kts`'s `run` task loads the repo-root `.env` (plain `KEY=VALUE` lines) into the
  `JavaExec` environment. The app reads config only from `System.getenv()`. With no `.env` present (Docker Compose and CI
  set real variables), the task does nothing.
- **Metrics**: `GET /metrics` (`plugins/Metrics.kt`) exposes Prometheus metrics through Ktor's `MicrometerMetrics` plugin:
  per-route request counts, status codes, response-time percentiles, and JVM/process metrics. Like `/health`, it's
  unauthenticated. A self-hosted Prometheus + Grafana on the EC2 instance scrapes it; see `infra/README.md`'s Metrics
  section. Self-hosting avoids CloudWatch's per-series custom-metric pricing.
- **Audit log**: `AuditLogService` writes to `entity_history` (V35) for reviews, meeting creation, watchlist edits, and
  meeting media changes. Recording is fire-and-forget (`runCatching`), so a logging failure never blocks the operation.
  There is no read endpoint yet.
- **Dashboard**: `GET /clubs/{clubId}/dashboard` (`DashboardService`) backs the club's stats page. It has cards for
  totals, timeline, category distribution, duration, a world map, genre comparison, and unanimous picks, plus a
  per-member filter.

## Frontend Conventions

- **Optimistic writes**: for inline edits (ratings, drag reorders, color and language changes), update local state before
  the PATCH and roll back only on failure. Use `useAsync`'s `setData`. Rollback must be a compare-and-swap (`matchesCurrent`),
  not a restore of an old snapshot. Two independent PATCHes can race, and a failed save must not overwrite a newer one.
- **Refetch without flashing**: `useAsync` exposes `reload` and `silentReload`. `silentReload` refetches without setting
  `loading`, so the page never unmounts and keeps its scroll position and open popovers. Use it for background polls and
  per-edit saves. Use `reload` only for structural changes that add or remove rows.
- **Polling**: `useSmartPolling` pauses while the tab is hidden and fires on return. `ClubLayout` polls the club every
  7.5 seconds, and the Meetings page polls every 5 seconds. Pages that read rating scales fold the scales' `silentReload`
  into their existing poll callback instead of adding a second timer. Failed background polls are dropped silently,
  because what's on screen is still valid.
- **Immediate-save lists**: lists saved on each change (rotation, language preferences) update local state through
  React's functional `setState` updater, and they wrap it in `flushSync` from `react-dom`. Without that, two quick actions
  can compute from the same stale array and drop a save. The language preference bug this prevented wiped both lists on
  every change.
- **Rendering**: `MeetingRows`, `MovieRow`, and `EpisodeRow` are `React.memo`'d, and their callbacks are wrapped in
  `useCallback`, so memoization isn't defeated by new prop identities. Helpers that patch a single review use
  `findIndex` and replace only the two slots they touch, rather than mapping over the whole club's history.
- **Callback refs**: when an element mounts only after data loads (behind `AsyncState`), an effect with `[]` deps can
  find `ref.current` still `null`. Use a callback ref so the observer attaches exactly when the element mounts.
  `useContainerWidth` does this.
- **Drag and drop**: `@dnd-kit` everywhere. Drag handles are a dedicated icon column, not the whole row. Each Watchlist
  member section gets its own `DndContext`, so cards can't cross sections.
- **Tabs**: every `Tabs` uses the `scrollable` variant with auto scroll buttons. The default variant can't be scrolled to
  on a narrow phone, which made later tabs unreachable.
- **TextField keys**: `TextField` forwards `onKeyDown` to its wrapper. Put key handlers in `slotProps.htmlInput`.

## Domain Model

### Club

- An isolated group with N members. Each member has a role; a club has at least one admin.
- Has a rotation order (ordered member list), used only when generating the schedule. Edited through
  `PUT /clubs/{clubId}/rotation`.
- Has two configurable rating scales, quality and sentiment, each an ordered list of labelled, colored options. Default
  quality: Excepcional!, Muito bom, Bom, Regular, Ruim, Horrível. Default sentiment: Adorei, Gostei!, Ambivalente,
  Indiferente, Desgostei, Detestei. See RatingScale below.
- **Language preferences**: `preferred_languages` (ranked) and `ignored_languages` (unordered), both ISO 639-1 codes,
  admin-only (`PATCH /clubs/{clubId}/language-preferences`). They drive title resolution (see Movie). An entry can be a
  bare language (`pt`) or region-qualified (`pt-BR`, `pt-PT`). A bare entry matches any region. A qualified entry matches
  only that region of a translation. The UI validates codes with `utils/language.ts`, built on `Intl.DisplayNames`, and
  rejects unknown codes before saving.
- **Public visibility** (V33): a club can be `is_publicly_viewable` (admin-only). Each member can opt in with
  `reviews_public` and `watchlist_public`. Anonymous readers get the club, and within it only the data members have
  opted into. This is enforced by `ClubService.readScope(clubId, viewerId)`, which returns a `ReadScope` with
  `canSeeReviewsOf`, `canSeeRatingsOf`, and `canSeeWatchlistOf`. Read paths go through it. The public UI lives under
  `/public/...`.

### Member

- Authenticates by email and password. Accounts are created only through invite tokens.
- Belongs to one or more clubs, each with a role.
- **Color**: `club_members.color`, not a global field, since it's a per-club identity. Auto-assigned from an 8-color
  palette (`MEMBER_COLOR_PALETTE` in `ClubService.kt`) by rotation order when the member joins. Editable by the member or
  any club admin (`PATCH /clubs/{clubId}/members/{memberId}/color`). It colors the chosen-by badge on the Meetings table.
- **Photo**: `members.photo_s3_key`, global, since a photo is identity rather than club styling. Only the member can
  upload it (`POST /members/{memberId}/photo`, multipart, jpeg/png/webp, 5 MB cap). Stored at
  `member-photos/{memberId}/{random}`, and the URL is computed at read time through `S3StorageClient.publicUrlFor`, so the
  bucket or CDN can change without touching data. The viewer's own avatar in the nav bar opens the uploader
  (`OwnPhotoUploader`). Whether photos replace the colored initials is a personal toggle (`MemberPhotoContext`,
  localStorage), off by default. A broken image falls back to initials automatically.
- **Site admin**: `members.is_site_admin` is a member-level flag, the only non-club-scoped permission. There is no UI or
  endpoint to grant it. Migration V23 set it on the earliest-created account. `AdminService.requireSiteAdmin` gates
  `/admin/*`. The Admin page (`/admin`) lists every user and every `MediaItem` site-wide, read-only, and the nav link is
  hidden from everyone else. The backend is the real enforcement.
- **Profile**: `GET /members/{memberId}/profile` (`ProfileService`) returns the member's four top-ranked movies. It's
  visible to the member, or to anyone who shares a club with them. It has no UI of its own. The dashboard's member cards
  show the same data.

### Meeting

- An event with a date. Optional `assigned_member` (whose round-robin slot it is). Null for a shared or merged meeting.
- Owns movie picks and episode assignments.
- Can be merged (picks move, the empty meeting is deleted), swapped (assigned members trade), postponed (the date
  changes), or split.

### MediaItem

- The universal handle for anything from TMDB. Columns: `type` (MOVIE, SERIES, or EPISODE), `tmdb_id`, `imdb_id`
  (unique), `title`, `year`, `poster_url` (a TMDB CDN URL), and the IMDB rating from OMDb.
- Created **only** from a successful TMDB lookup, never from freeform input. Nothing should reference a MediaItem that TMDB
  couldn't derive.
- Movie and Series catalog rows each carry a `media_item_id`, populated synchronously when the item is first added. Episode
  gets one only when `EpisodeService.refreshMetadata` runs, so `EpisodeResponse.mediaItemId` is nullable.
- **IMDB rating** is the only rating source in the app. TMDB's `vote_average` was removed entirely, so the UI shows a bare
  number (`8.7`) with no source label. A row without a rating simply shows none.
- **Refresh**: `POST /media-items/{mediaItemId}/refresh-metadata` refreshes Movie and Series, dispatching on the item's
  type. It isn't club-checked, because a MediaItem is global. It's gated by plain `auth-jwt`, the same as
  `GET /movies/search`. Episodes keep their own `POST /episodes/{episodeId}/refresh-metadata` route, because an episode
  that has never been refreshed has no `mediaItemId` to address. The frontend uses that route for episodes and the
  consolidated one for Movie and Series. `POST /admin/metadata-refresh` runs the nightly sweep on demand and returns its
  result synchronously.
- **Nightly sweep** (`MetadataRefreshJob`, 04:00 UTC, in-process coroutine loop, one hour after the backup timer):
  - Budget: 20% of the combined Movie, Series, and Episode count, recomputed each run. Each refresh is spaced by
    `callDelay` (3 s). The budget fits OMDb's 1,000-requests-a-day free tier, which every caller shares.
  - Priority: unreleased rows last, then rows with no rating, then the oldest-fetched first. A row fetched in the last
    14 days is skipped unless it was released in the last 4 months.
  - Watchlist-only items (a Watchlist entry with no catalog row) are included through
    `findWatchlistOnlyCandidates`, so a backlog gets fixed even if nobody opens the Watchlist.
  - Best-effort: one failing candidate never stops the run.

### Person

- A director (Movie or Episode) or creator (Series), normalized into `people`: `name`, `imdb_id` (unique when set), and
  `tmdb_id` (unique when set). `PersonRepository.findOrCreate` is the only write path.
- Dedupe prefers `tmdb_id`. TMDB's credits always include it, so a person gets one row from the first reference.
- `Movies` and `Episodes` carry `director_person_id`, and `Series` carries `creator_person_id`. Each repository left-joins
  `people` to rebuild `director`, `directorImdbId`, and `creator` for callers, so the API is unchanged.
- The director's IMDB id comes from a best-effort `/person/{id}/external_ids` call and never blocks a movie or episode
  save. Creators skip that lookup, since nothing reads a creator's IMDB id yet.

### Movie

- **Two levels**: a global catalog row in `Movies` (deduplicated by `imdb_id`, shared by every club) and a per-meeting pick
  row in `MeetingMovies` (`chosen_by`, `custom_title`, `display_title_preference`, `display_language_code`, `watch_link`).
  The pick's id is the id routes use. The catalog row is internal.
- **Adding**: any member can add a movie to any meeting, by IMDB URL or id, or by TMDB id from a title search
  (`GET /movies/search`). Both paths resolve through TMDB. An existing catalog row is reused without refetching. A
  `(meeting, movie)` unique constraint rejects duplicates in the same meeting. The same movie can be picked again at a
  different meeting, and its review is shared across all those picks.
- **Cached TMDB metadata** on the catalog row: `original_title`, `original_language`, `translations` (from TMDB's
  `/translations`, with empty entries dropped), year, director, runtime, genre, `origin_country`,
  `production_countries`, `director_imdb_id` (a best-effort lookup, used to link the director's name), the OMDb IMDB
  rating, `poster_url` (via the linked MediaItem), and `metadata_fetched_at`. Refreshing one pick refreshes the shared
  catalog row for every pick of that movie.
- **Title resolution** (`resolveTitle` in `frontend/src/utils/title.ts`, client-side), in this order:
  1. `CUSTOM` with a custom title: use it.
  2. If the original's language isn't in `ignored_languages` (or is unknown): use the original.
  3. If `LANGUAGE` is set and a translation matches `display_language_code`: use it.
  4. Otherwise try `preferred_languages` in rank order. The first match wins, and a region-qualified entry must match its
     region.
  5. Otherwise use the original.

  `ENGLISH` was dropped as a preference, because `LANGUAGE` with `display_language_code` covers it.
- **Where to watch**: `watch_link` is per pick, not global.
- **Ratings**: each member can give one quality and one sentiment rating, both optional, plus a comment. They're keyed to
  the global movie (`member_movie_reviews.movie_id`, V34), so every pick of a movie across meetings and clubs shares one
  review per member. A rewatch updates that review. `PUT /movies/{id}/review` writes quality, sentiment, and comment
  together. `PATCH .../review/quality` and `.../review/sentiment` each touch one field. Both repository writes use an
  atomic `upsert`, so two independent first-time PATCHes can't race into a duplicate insert. Episodes have the same split.
  Series and seasons don't, because nothing in the UI rates them inline.
- **Moving a pick**: `PATCH /movies/{movieId}` with `meetingId` moves the same `MeetingMovies` row to another meeting in the
  same club, keeping its reviews, custom title, and watch link. The target must not already have the movie. The meetings
  table supports drag-and-drop for this.
- **Deleting a pick** removes only that meeting's pick. The catalog row and other clubs' picks are untouched.
- **Personal ranking** (`personal_rank_movies`, V36, per member per club): a member's own order of movies they have
  rated.
  - Only manually placed rows are stored, at positions `0..k-1`.
  - Rated but unplaced movies are listed after them, ordered by an estimate of quality × sentiment. Each option's score is
    `1 − rank/(count−1)`, and a missing option counts as 0.5.
  - Unrated movies never appear.
  - Visibility follows `ReadScope.canSeeRatingsOf`.
  - `RankingService` owns the logic. `GET /clubs/{clubId}/members/{memberId}/ranking/movies` returns the list, and
    `PATCH /clubs/{clubId}/ranking/movies/{movieId}` takes a 0-based target position. The position is clamped to the list's
    bounds, and an unrated movie is rejected.
  - Dashboard cards (`MemberProfileCard`) show the top four placed movies and the lowest placed pick. The profile endpoint
    returns the same placed list.
- **Movies only**: a movie in a meeting can move to a member's Watchlist and back, and a Watchlist movie can be scheduled
  onto a meeting. Meeting-to-Watchlist is the frontend composing an add and then a delete, so a rejected add leaves the
  pick in place. Watchlist-to-meeting is one atomic call, `POST /meetings/{meetingId}/movies` with
  `fromWatchlistEntryId` (`WatchlistService.moveEntryToMeeting`). Any club member can do it, even from someone else's
  Watchlist, because a split composition would add the movie and then fail the owner-only delete.
- **No standalone search-and-add page.** Search happens from a meeting's Add toggle or the Watchlist's add form. The club's
  Series tab stays, because it's the browse list for followed series.
- **Add forms**: a meeting's Movie/Series `ToggleButtonGroup` shows one add form at a time. The "Up next" episode chips
  stay visible.

### Series → Season → Episode

- A parallel track to movies, and it can share meeting dates.
- **Global catalog**: Series, Season, and Episode are all global. They're deduplicated by `imdb_id` (Series),
  `(series, number)` (Season), and `(season, number)` (Episode), and shared across clubs. Only the club's follow
  (`chosen_by`, `custom_title`, `display_title_preference`, `display_language_code` on `ClubSeries`) is per club. A club
  follows each series once (`(club, series)` unique). Season and Episode ids are global.
- **Episode scheduling** is a join, so different clubs can schedule the same episode at different meetings. Moving an
  episode is `unassignFromMeeting` followed by `assignToMeeting`, because the join has no fields to preserve.
- **Ratings** are per member per global entity: one rating for a series, season, or episode, whichever club it was
  watched through. Series, Season, and Episode assume watch-once, linear progression. Movies are also one review per member
  per global movie, but a movie can be rewatched and picked again.
- **Series metadata**: `original_title`, `original_language`, `translations`, year, genre, `origin_country`,
  `production_countries`, the OMDb IMDB rating, creator, poster, `metadata_fetched_at`, and `status` (TMDB's "Ended",
  "Canceled", etc., used for the up-next suggestions). There's no director or runtime at series level. Title resolution is
  the same as for movies, using the club's `ClubSeries` fields.
- **Adding a series** (by IMDB URL or TMDB id) runs `importSeasonsAndEpisodes` best-effort, so the seasons and episodes
  appear immediately. A transient failure can leave the catalog incomplete, and nothing retries automatically.
  `POST /series/{seriesId}/import-seasons` is the recovery path, behind a "Refresh seasons/episodes" button. It's idempotent.
- **Numbering**: `importSeasonsAndEpisodes` treats OMDb's (IMDB's) numbering as authoritative, because some TMDB entries
  number by broadcast order (Cowboy Bebop, for example). Each TMDB episode is matched to an OMDb one by title similarity
  (`episodeTitleSimilarity`). A confident match takes OMDb's number. Otherwise TMDB's number is used.
  - "Already exists" is checked against a snapshot of the episodes present before the run began. Checking against episodes
    created earlier in the same run would wrongly merge two-part episodes such as "Jupiter Jazz (1)" and "(2)".
  - `(season, number)` collisions are tracked live across the run, because that's a real database constraint.
- **Episode metadata**: `air_date`, `overview`, `runtime`, director (a `people` row), `imdb_id` (from `external_ids`,
  requested with the episode fetch), `imdb_rating` (OMDb, using `imdb_id`), and `metadata_fetched_at`. Episodes have no
  poster or title of their own beyond the CSV or user-entered title. The meetings table shows the episode's own rating or
  nothing. It never falls back to the series rating.
- **Episode codes**: rows show `S#E#`. `Episode` has only `seasonId`, so season numbers come from `GET /seasons/{seasonId}`
  through the shared `useSeasonNumbers` hook. `episodeCode()` (`utils/episode.ts`) falls back to `E#` while loading, and
  zero-pads to the widest number in view. Season width comes from `GET /seasons/{seasonId}/siblings`, and episode width
  from that season's own list.
- **Up next**: `GET /clubs/{clubId}/episodes/next-suggestions` suggests, for each followed series, the earliest unscheduled
  episode for this club. Series with nothing left are omitted. A series whose `status` says it's no longer running is
  skipped, unless the club is watchlisting it. Series with no `status` yet count as running.
- **CSV import of series** loads the full season and episode catalog from TMDB first, then matches each CSV row by
  `(season_number, episode_number)`. A row with no matching TMDB episode is a warning. If the series can't be matched to
  TMDB, the importer creates seasons and episodes from the CSV alone.

### WatchlistEntry

- Personal to a member within a club, and visible to all club members. A club member can add to any member's list, through
  the optional `memberId` on `POST /clubs/{clubId}/watchlist`.
- References a **MediaItem** (movie or series). Entries are added by TMDB search only. `(club, member, media_item)` is unique.
- **Position** is one mixed list per member (movies and series together), scoped to `(club, member)`. A card can be moved
  to any index with `PATCH /watchlist/{id}` (`{ position }`, 0-based, clamped). Every sibling between the old and new
  positions shifts in the same call. Any club member can reorder any list, but only the owner can delete an entry
  (`requireOwnedEntry`). Reordering is optimistic, with a rollback on failure.
- **Titles**: entries resolve their title through the same `resolveTitle` as picks, using the underlying catalog row's
  `original_language` and `translations`. Entries have no per-entry title overrides. A Watchlist add always creates the
  catalog row too (`findOrCreateCatalogMediaItem`), so title resolution works for entries that were never picked.
  Entries from before that change are backfilled on read (`enrichCatalogTitles`, concurrent and best-effort) and by the
  nightly sweep.
- **Layout**: `WatchlistPage` shows one section per member, the viewer first, then the rest in rotation order. Each section
  is a CSS grid of poster cards (`repeat(auto-fill, minmax(150px, 1fr))`), not a board of columns.
- **Notes**: entries have no free-text field.
- **Add form**: one form inside the viewer's own section, with a Movie/Series toggle that picks the search autocomplete.
- **Target-meeting picker** (for scheduling a Watchlist movie): an `Autocomplete` ordered by `orderMeetingsByProximity`
  (`frontend/src/utils/meetings.ts`), anchored to today, since the Watchlist page has no current meeting.

### RatingScale

- Two per club (quality and sentiment). Each is an ordered list of options. Every option has a required hex `color` and an
  optional `emoji`. Position `0` is the best option.
- Seeded with the defaults above at club creation. `V17` and `V18` retrofitted the palettes onto existing clubs, matching
  each option by exact old label and color, so customized colors stay put.
- **Admin edits**: rename, recolor, reorder (`PUT .../rating-scales/{scaleId}/order`), add, and delete. Deleting an option
  requires naming a replacement in the same scale (`?reassignToOptionId=`). `ClubService.deleteRatingOption` reassigns
  reviews across movies, series, seasons, and episodes before the delete. The last remaining option can't be deleted.
  Survivors are renumbered to `0..N-1` immediately, through `assignContiguousPositions`, because rank display and
  "next position" assume no gaps.
- **Color picking**: every user color choice uses `PastelColorPicker`, a hue slider at fixed pastel saturation and
  lightness. Every color it produces is pastel. Stored values are still hex. Seeded palettes aren't all pastel (quality
  mixes pastel and solid), and they aren't rewritten. Chip text is white or dark, chosen by luminance (`utils/color.ts`).
- **Inline rating box** (`InlineRatingEditor`, Meetings table): a gradient box that blends the quality and sentiment colors
  around the midpoint, with a blend percent of 0–50%. The fill content is a personal setting, stored in localStorage through
  `RatingDisplayContext`: `Number` (rank digit), `Description` (full label), `Initials` (first letter), or `No text`. Each
  is always available, so screen width doesn't pick for the reader.
  - A missing rating renders as transparent with no text. Fill color only ever means a rating that was given.
  - The blend band is drawn only when both ratings are set.
  - The dashed club-colored outline stays until both are set, so a half-rated box still looks clickable.
  - The tooltip lists each scale with a dot in the option's color, or "Not rated."
  - Width comes from the widest content the scale can produce (digits for `Number`, the longest label for `Description`),
    in `ch` units so it scales with font size. Every cell computes the same width.
- **Saving**: optimistic, as described under Frontend Conventions. The save is the only request. The 5-second poll
  reconciles other members' changes.

## Schedule Model

- The schedule is generated a year at a time, at year end for the coming year.
- Each meeting has an optional `assigned_member` from the rotation. Swapping, merging, and postponing change those fields.
- Meeting sections use year tabs derived from `Meeting.date` (no year field). The newest year is first. It defaults to the
  current year, or the latest year with meetings. Landing on the current year scrolls to the next upcoming meeting, or to
  the last one if the year is over. That scroll happens once per selection, so polling doesn't keep moving the page.
- **Meetings table**:
  - Two toggles (`MediaTypeFilterButtons`) show or hide movies and episodes. Movies default on and episodes default off.
    The choice persists in localStorage. The Calendar tab uses the same component, with movies only by default.
  - A leading Date column shows a meeting's date once, on its first visible row. A top border starts each meeting's block.
  - A meeting with nothing visible still gets a row ("Nothing picked yet" or "Hidden by filters"), which is also its drop
    target.
  - A pick's title links to `/meetings/{id}`. A separate icon links to IMDB, and both stop propagation so they don't start
    a drag.
  - Movies sort by the chooser's rotation order, then alphabetically. Episodes keep season and episode order.
  - Drag and drop moves a movie or episode to another meeting's block.
- **Meeting detail**: Swap and Merge pick their target from an `Autocomplete` (`orderMeetingsByProximity`, which puts the
  four nearest by date first). Empty sections are hidden. Previous and next buttons flank the heading.
- **Calendar tab** (`/clubs/{clubId}/calendar`): a poster-first view. It shares the year tabs and the toggles with the
  Meetings table. Cards are grouped by month, one card per pick. Episodes use their series' poster.
  - Rows balance across the width (`balancedColumns`, measured with a `ResizeObserver`), so 7 cards at 4 per row become
    4+3, not 4+3 by accident.
  - **Share image**: a month's share icon renders its poster grid into a 1080×1920 PNG (Instagram Stories' 9:16) on a
    `<canvas>`, using `utils/monthShareImage.ts`. It uses the Web Share API when available and falls back to a download.
    It can't post into Instagram directly.
  - The grid's row gap grows when there are few rows, capped at `MAX_ROW_GAP`. Any leftover space becomes top and bottom
    margin. Tiles shrink only if the grid doesn't fit at the base gap. The layout was tuned by eye against exports of 4, 5,
    8, and 10 posters.
  - TMDB's CDN sends no CORS headers, which would taint the canvas. Posters are fetched through
    `GET /media-items/image-proxy?url=...`, which is unauthenticated but only accepts `https://image.tmdb.org/` URLs, so it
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
- Public read-only view, opted into per club and per member
- Metadata refresh: nightly sweep, plus manual refresh per item
- CSV import for the existing 2025–2027 data
- Year-at-a-time schedule generation
- No push notifications

## Existing Data

The CSV importer reads the club's own spreadsheet exports, which aren't committed to the repo. There are three kinds:

- Movies by year: the main schedule and ratings
- Series: episodes with watch dates and ratings
- Reserve: a per-member watchlist backlog

The importer also accepts `comments`, a per-movie comments file.

CSV conventions:

- `Choice` is the member initial (for example `A` or `B`) who chose the movie. It's arbitrary and club-configurable, not
  hardcoded. The `mappings` request field maps each initial to a member id per import.
- A blank `When?` inherits the date from the row above.
- `IMDB Id` is the `tt` id used for the TMDB lookup.
- The importer reads only `Choice`, the rating columns, and `IMDB Id`. Descriptive columns (title, year, director, duration,
  genre, country) are ignored, and TMDB supplies them.
- The series file has one `IMDB Id` per series, read from the series header row. It drives the full-catalog import
  described under Series. An absent id skips that series with a warning.
- Series rows with `Choice` = `Film` are standalone companion movies. The series importer parses them
  (`SeriesBlock.standaloneFilms`) and ignores them, with no warning.
- `POST /clubs/{clubId}/import` accepts several `file` parts in one request. Each is imported against the same `type` and
  `mappings`, and the results are merged: counts are summed, and `skipped` and `warnings` are concatenated.
