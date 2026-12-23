# TODO

- [x] Allow to associate emojis to ratings — added an optional `emoji` column on `rating_options` (mirrors how
  `color` was added: migration, table, repository, service, routing DTOs/routes all the way through), editable
  next to each option's color/label in `RatingScalesSection`. Deliberately scoped to data + editor only for now —
  not surfaced as a new Meetings-table fill-content mode; its only consumer right now is the Calendar share-image
  export below.

- [x] Add next/previous meeting buttons to meeting page — flank the meeting detail page's heading
  (`NavigateBeforeIcon`/`NavigateNextIcon`), stepping chronologically through the club's *entire* history (not
  just the current year tab) via the full `meetingsApi.list(clubId)` fetch the page already had for its
  swap/merge picker. Disabled at either end of history.
- [x] Remove Back to Meetings/Watchlist buttons — removed from the meeting detail page; the club nav tabs
  already cover getting back to either, and the new prev/next buttons above cover the "keep moving through the
  schedule" case these were really standing in for.

- [ ] Allow users to choose 4 favourite movies
  - [ ] Use then on dashboard

- [x] Change sorting to media release date inside meetings — movies now order by `Movies.release_date` (day-level
  TMDB precision, not just `year`), episodes by `Episodes.air_date`, both ASC with Postgres' own NULLS LAST
  default for a never-refreshed pick; original title (movies) / season+episode number (episodes) breaks ties or
  stands in when the date is unknown. This reverses the earlier documented choice to leave episode order on
  season/episode number — explicitly requested this time.
  - [x] Applied at the repository level (`ExposedMovieRepository`/`ExposedEpisodeRepository`'s `listByMeeting`/
    `listByMeetings`), not re-sorted per caller, so it's automatically consistent across the meeting detail page
    (`MovieSection`/`EpisodeSection`, which call these directly), the all-meetings table and Calendar tab (both
    via `MeetingService.loadPicks`, which no longer needs its own rotation-order comparator — removed along
    with the now-unused `clubRepository` dependency on `MeetingService`). Verified via new repository
    integration tests (distinct release/air dates sort correctly; missing dates fall back to title/season+episode
    number) plus a live before/after check against real DB rows with the dates flipped. Note: existing seed/
    pre-existing production rows mostly have `release_date` still null (added as a column after they were last
    refreshed) — they'll fall back to the title tiebreak until a metadata refresh backfills it, not a bug in this
    change.

- [x] Validate why requests are so slow
    - [x] /meetings:
        - Waiting: 292 ms
        - Receiving: 854 ms
        - Content: 3 MB
        - Confirmed: every Movie/Series pick embeds its full TMDB `translations` array (up to ~80 entries), even
          though `resolveTitle` only ever consults it once a pick's original-language is on the club's
          `ignoredLanguages` (empty by default) — dead weight on nearly every poll tick, worse for episode picks
          since each one re-embeds its *entire* parent series (translations included).
    - [x] Dropped `translations` from the movie/series picks embedded in `GET /clubs/{clubId}/meetings` and
      `GET /meetings/{meetingId}` (`MovieRow`/`SeriesRow.toResponse(includeTranslations = false)` in
      `MeetingRoutes.kt` — the public, unauthenticated `/public/{clubId}` views were deliberately left untouched,
      since they have no authenticated on-demand endpoint to backfill from and aren't polled at the same 5s
      cadence). Backfilled on demand instead, never requiring an extra click: a new `GET /movies/{movieId}`
      (mirroring the existing `GET /series/{seriesId}`) is fetched lazily — `frontend/src/hooks/useTranslations.ts`
      for row components (`MeetingsPage.tsx`'s `MovieRow`/new `SeriesTitle`, `MovieSection.tsx`'s title dialog),
      a plain cache read in `CalendarPage.tsx`'s `cardsFor` (which builds poster-card data outside a render, so it
      can't use the hook) backed by a background effect that kicks off the same fetch. Cached per movie/series id
      for the tab's lifetime in `utils/translationsCache.ts`, since translations only change on a metadata
      refresh. `utils/title.ts`'s new `needsTranslations()` mirrors `resolveTitle`'s own ignored-language
      short-circuit to decide when a fetch is actually worth it — for most clubs/picks, never.

- [x] Is filtering meetings per year a good choice? — kept the year-tab approach (matches how the schedule is
  generated, bounds render cost without real pagination), but moved `useYearTabs`' selected year from local
  `useState` to a `?year=` URL search param (`replace: true`, so switching years doesn't spam browser history).
  No page ever shows more than one year at once, so a single param covers it cleanly; a given year's view is now
  bookmarkable/shareable and survives a refresh. Verified in a real browser: tab click updates the URL,
  `history.length` stays unchanged (confirms `replace`), and navigating fresh to a `?year=` URL lands on that year.
  - [x] If param not on URL, should infer year to current year, or next available year, or latest, in this order
    - New `pickDefaultYear` (`utils/meetings.ts`), shared by `useMeetingYears`/`useYearTabs`: current year if it
      has data, else the *nearest future* year with data (not just whichever's numerically largest), else the
      most recent year overall. `meetingsApi.list`/`listYears`-backed pages always called the fetch with a
      resolved year already (that part wasn't actually broken), but the URL itself stayed bare until the reader
      clicked a tab -- both hooks now write the inferred default onto `?year=` once their data has loaded, so a
      fresh/bookmarked page reflects the year it landed on instead of looking unset.
    - [x] Always make sure meetings is called with an year param -- already true (`effectiveYear` always
      resolves to a concrete number before the fetch fires); the actual gap was the URL, fixed above.

- [x] `GET /clubs/{clubId}/meetings` wasn't actually using the year filter — the `?year=` param above only ever
  filtered client-side; the backend still returned the club's *entire* meeting history on every call (and every
  5s poll). `MeetingRepository.listByClub` now takes an optional `year`, filtered at the SQL level
  (`Meetings.date` between Jan 1/Dec 31 of that year); the route reads `?year=` and passes it through. A
  year-scoped response can no longer tell the frontend which *other* years exist for the tab picker, so added a
  sibling `GET /clubs/{clubId}/meetings/years` (`MeetingRepository.listYears`, a cheap distinct-years query) and
  a new `useMeetingYears` hook (replacing `useYearTabs` for `MeetingsPage`/`CalendarPage` only — `useYearTabs`
  itself is untouched, still used as-is by the public, unauthenticated Meetings/Calendar pages, which weren't
  part of this pass). Verified against the real dev stack: initial load fetches `?year=<current>` plus
  `/meetings/years` in one shot, clicking a different year tab re-fires the meetings request scoped to that
  year, and the Calendar tab's translations backfill/poster grid still work unchanged.

- [x] Change import to admin — moved the CSV import form off its own top-level "Import" tab (visible to every
  member, even though `ImportService`'s methods already call `ClubService.requireAdmin` server-side, so a
  non-admin would only find out after submitting) onto `ClubOverviewPage` as a new `ImportSection`, gated the
  same way the page's other admin-only sections already are (`if (!isAdmin) return null`). Verified in a real
  browser: the nav no longer shows an Import tab, and the section renders correctly at the bottom of Overview.

- [x] Home is the person last visited club, the person can change it. — `ClubLayout` persists `clubId` to
  `localStorage` (`utils/lastVisitedClub.ts`) on every club-scoped page visit; the root `/` route resolves to a
  new `HomeRedirect` that sends a returning member straight there instead of always landing on the bare club
  list, falling back to it if nothing's stored yet (or the remembered club turns out stale). "The person can
  change it" just by visiting a different club — no separate "set as home" control. Verified in a real browser
  across repeated runs.

- [x] Keep outline if one of the choices not made — `InlineRatingEditor`'s dashed outline was dropped as soon as
  *either* quality or sentiment was set (`hasAnyRating`), leaving the still-unrated half with neither fill nor
  border once the other half was. Now keyed off `bothSet` instead, so the outline stays until both are given.

- [x] When translation info needed, consult an translations endpoint, so we can minimize data transferred — see
  the "Validate why requests are so slow" entry above, same piece of work.
  - [x] Currently we are getting the whole film data. We should only bring translations data on the endpoint —
    `GET /movies/{movieId}` (its only consumer was this exact backfill) replaced outright with
    `GET /movies/{movieId}/translations`, returning just the list. Series keeps its existing full `GET
    /series/{seriesId}` (SeriesDetailPage/SeasonDetailPage genuinely need the whole object) and gains a sibling
    `GET /series/{seriesId}/translations` alongside it. Verified in a real browser: every `/translations` call
    returns 200, and nothing still calls the old full `GET /movies/{movieId}`.
  - [ ] Remove translations from any other endpoint

- [ ] Change watchlist meeting move to a dialog
  - [ ] Have an upper selection of Month Year
    - [ ] Open dialog on the one that has the next meeting without a contribution from the member
    - [ ] If the member is making changes in the last 5 minutes, try to reopen on his latest choice (on device)

- [ ] Add pagination to all list endpoints. You may pull everything, but prepare to use pagination structures

- [ ] Change Image Export:
  - [ ] If on mobile, prefer the default share menu, with direct link to platforms — already implemented
    (`CalendarPage.handleShare` tries `navigator.share`/`canShare` with the generated file, falling back to a
    plain download). Confirmed on Android Firefox the fallback (download dialog) is what actually fires, because
    that browser doesn't support file sharing via the Web Share API yet (behind a flag / unimplemented, unlike
    Chrome Android and Safari iOS) — not a bug in our code, nothing to fix here short of Firefox adding support.
  - [x] Add some margin above, adding music hides the month header in Instagram — split the old single `PADDING`
    constant's top-margin role into a dedicated `TOP_MARGIN` (160px, up from the old 60px), used only for the
    space above the header label/grid, leaving the side/bottom margins (`PADDING`) unchanged.
  - [x] Add emojis of your review to the top right of the movie poster. Half of the emoji will be outside the poster
    — `CalendarPage`'s poster cards now carry the viewer's own quality+sentiment emoji(s) for that pick (whichever
    rated option(s) have one configured, empty when unrated or no emoji set — no fallback), threaded through
    `generateMonthShareImage`'s new `MonthSharePoster` shape and drawn by `drawEmojiBadges` as circular badges
    centered on each tile's top edge near the right corner (half above/outside, half below/inside), stacking
    leftward if both quality and sentiment are set. On-screen poster cards are untouched — this only shows up in
    the exported/shared image, per scope.
    - Re-verified end-to-end against current source (real browser, seeded dev stack): set an emoji on a rating
      option, rated a movie with it, exported the share image — badge renders correctly. No code bug found.
      Reported "not appearing" is most likely a deployment gap, not a regression: this feature landed after the
      last successful production deploy (still stuck since 2026-09-14, see the earlier deploy-pipeline findings),
      so it simply isn't live yet if that's what was being checked. Left unchecked pending confirmation of which
      environment was tested.

- [x] Add a public visualization view, where we can turn certain thing public for a club
  - [x] like overview, meetings, watchlist and calendar — "overview" turned out to mean the main meetings-over-
    the-year view (`MeetingsPage`'s own index route), not a separate club/member-roster page; shipped as three
    unauthenticated pages (`/public/{clubId}`, `.../watchlist`, `.../calendar`) under a new standalone
    `PublicClubLayout`, deliberately fresh/simplified components rather than stripped-down copies of
    `MeetingsPage`/`WatchlistPage`/`CalendarPage` — those pages' drag-and-drop/optimistic-save internals have no
    public-view use, and dragging them along would only add risk to a new unauthenticated surface. Only
    `utils/posterGrid.ts`'s pure `balancedColumns`/`chunkRows` got extracted out of `CalendarPage.tsx` for actual
    reuse (`PublicCalendarPage`); no other authenticated page was touched. The share-image export stays
    authenticated-only, out of scope here.
  - [x] with granularity of what is public, such as:
    - [x] if a member allows their reviews as publicly viewable — `club_members.reviews_public` (default false,
      opt-in), self-or-admin editable. Opting out hides a pick's *entire* attribution to that member when they're
      the chooser (confirmed: not just their rating/comment) — a non-chooser reviewer opting out only drops their
      own review entry, the pick itself stays visible if its chooser opted in. An episode pick with no linked
      series (nothing to attribute to) is shown regardless, with just its own reviews filtered.
    - [x] if the club is publicly viewable — `clubs.is_publicly_viewable` (default false), admin-only
      (`PATCH /clubs/{clubId}/public-visibility`, a switch + copyable link in `ClubOverviewPage`'s new
      `PublicVisibilitySection`). `ClubService.requirePubliclyViewable` 404s identically whether the club doesn't
      exist or just isn't public — no existence leak. Watchlist got its own independent opt-in,
      `club_members.watchlist_public` (also default false) rather than being covered by the reviews flag, since
      the product owner wanted the two kept separate.
  - Backend: new `PublicClubService` (`service/PublicClubService.kt`) owns every filtering rule above, composing
    `ClubService`/`MeetingService`/`WatchlistService` rather than teaching any of those three a public-only branch
    — `MeetingService.loadPicks` went `private` → `internal` for this reuse (zero behavior change, re-verified by
    `MeetingServiceTest`), and `WatchlistService` gained a `listPublicEntries` sibling to `listEntries`. New,
    separate, unauthenticated `routing/publicview/PublicRoutes.kt` (not nested inside any `authenticate {}`, same
    posture as the existing image-proxy route) — kept physically apart from every authenticated `*Routes.kt` file
    on purpose, so the auth boundary for this first real "public club data" surface stays visible at a glance.
    `PublicClubServiceTest` covers the null-series case and the 404-parity requirement (see below for the pick-
    visibility distinction it originally covered, since reworked).
  - [x] Public should have similar functionalities than normal view:
    - [x] All films from the club should be visible, independent of chooser — reworked the rule above: a pick is
      now *never* hidden for being someone's choice. `reviewsPublic = false` now only hides that member's own
      rating/comment wherever it appears, and — when they're a pick's chooser — their attribution (name/color
      badge) to it, via `collectSurfacedMemberIds` simply not resolving an opted-out chooser into the public
      `members` list (the frontend's `PublicMemberBadge` already rendered "—" for an unresolved member, so this
      needed zero frontend change). Confirmed live: a club member with `reviewsPublic=false` still has their pick
      fully visible (title/year/director/genre/country/rating), just with "—" instead of their badge, while a
      third member's own opted-in review on that same pick still shows.
    - [x] Filter out films/series — added the same movies/episodes `MediaTypeFilterButtons` toggle the private
      Meetings/Calendar pages have, to both `PublicMeetingsPage` and `PublicCalendarPage` (the latter previously
      had no toggle at all despite its own doc comment claiming "movies-only by default" — it actually always
      showed both unconditionally, a stale comment now made true). Not `localStorage`-persisted like the private
      pages' — there's no single viewer's preference to remember on a shared/anonymous link.
    - [x] UI should match private UI as much as possible — added the same year/director/runtime/genre/country/
      IMDb-rating fields the private table shows, to the public pick cards, built from the *same* shared
      utilities (`formatDuration`, `CountryFlags`, `TruncatedList`, `ratingLabel`) the table cells call, via one
      new `PickMetaLine` component — so the formatting itself can't drift between the two surfaces even though
      the layouts (table vs. flowing card line) necessarily differ. Also extracted `groupMeetingsByMonth` to
      `utils/meetings.ts` — `CalendarPage`/`PublicCalendarPage` had a byte-identical copy of it, the one actual
      case of real duplication found while looking at this.
    - [x] If possible, reuse same page, but with limitations — looked at this directly: the private Meetings
      table's column model (one fixed column per club member) is structurally incompatible with public view,
      where the visible member set varies *per pick* (each reviewer independently filtered by their own opt-in).
      Sharing the actual table component would mean redesigning that column model for the page every member uses
      daily, plus threading an `editable` flag through drag-and-drop/optimistic-save internals that should never
      be reachable unauthenticated — concluded not worth it. Kept the pages separate but closed the gap another
      way: everything that's genuinely shareable (title resolution, poster-grid math, year tabs, season numbers,
      the media-type toggle, and now the metadata formatting above) already lives in one place either way, so a
      future formatting change still only happens once.

- [x] Added a "← Back to watchlist" link on the meeting detail page, next to the existing "← Back to meetings" one.
- [x] Moved the watch-link input onto its own line in the add/edit movie form so it's not cramped on narrow
  screens.

- [x] When resolving a movie title, if the original is excluded, but there is no preferred title in a preferred language, still use original.
  `resolveTitle` (`utils/title.ts`) no longer falls back to "any other non-ignored translation" as a last resort
  before original -- that was unrequested guesswork. Order is now: CUSTOM > original (if not ignored) > LANGUAGE
  override > preferred-languages list > original.

- [x] Merge the edit title and choose language dialogs into a single one, invoked then a translate icon is clicked
  - [x] Have 2 + X radio button options:
    - [x] Default
    - [x] Custom
    - [x] X Exhibition Languages
  One `TranslateIcon` (`MovieSection.tsx`) replaces the old pencil + globe icons; the custom-title TextField only
  appears once "Custom" is picked.

- [x] Create importer for sample Comments csv file — new "comments" import type
  (`CommentsCsvParser`/`ImportService.importComments`). Matches each row's informal title against the club's
  already-imported movies by fuzzy similarity (no IMDB id in this file to match by exactly), reuses the existing
  `csvDisplayName -> member` mapping mechanism for the per-member columns, and preserves each member's existing
  quality/sentiment rating when writing just the comment (same full-overwrite `upsertReview` every rating write
  already has to work around).

- On Movie Details:
  - [x] Movie Details start uncollapsed if has space for two posters — measured via `useContainerWidth`
    (previously CalendarPage-only), compared against 2x the expanded poster width.
  - [x] Have bigger posters, start at 350px width — also bumped the underlying TMDB image tier (w154 -> w780) so
    they're not just bigger but not blurry at that size either.
      - [x] If device resolution small enough, and in portrait mode, occupy most of width and put info bellow poster
      - [x] Otherwise, keep info to the right of the poster

- [x] Hide empty sections in the meeting detail page (movies/episodes) — each section now hides its own heading
  and divider entirely once known-empty (episodes also needs no suggestion chips), while the add Dialog stays
  mounted so there's still a way to add the meeting's first movie/episode.

- [x] "Animation, Comedy +1" and "Drama, Adventure +1" still break in two lines — `TruncatedList`'s char-count
  budget is only an approximation of rendered width, so a string sitting right at the boundary could still be a
  hair too wide; added `whiteSpace: nowrap` to the Genre cell as a hard guarantee on top of it.

- [ ] Feedback from Camila Defensor (2026-09-13), grouped by area:
    - Watchlist:
        - [ ] Fix the meeting-selector icon on the Watchlist page — the arrow renders crooked/misaligned and it's
          visually bothersome. Investigated in a real browser (seeded local dev stack): the popup-indicator arrow
          is precisely centered in its button (28px button, 24px icon, 2px padding all sides) — not reproducible
          as-is. Left open pending a fresh repro (different browser/zoom/width?) rather than guessing at a fix for
          something that measures as correct.
        - [x] Clicking the Watchlist's meeting selector doesn't change the cursor to a pointer — it should look
          clickable/actionable on hover. Confirmed via computed style (hovering the field hit an `<input>` with
          `cursor: text`) and fixed with a targeted `sx` override on the Autocomplete
          (`& .MuiInputBase-input { cursor: pointer }`) rather than `readOnly`, which would have also blocked
          typing to filter the meeting list.
        - [x] Change the IMDB link icon on the Watchlist to the actual IMDB logo/icon instead of the current generic
          one. Fixed via a shared `ImdbIcon` component, so this also covers the same ask on the Meetings table below.
        - [x] Add a movie/series add box at the top of the Watchlist page, and allow any member to add entries to
          anyone's list (not just their own section). Backend: `WatchlistService.addEntry` takes an optional
          `targetMemberId` (not owner-restricted, same posture `moveEntry`/`moveEntryToMeeting` already had).
          Frontend: one `AddToWatchlistForm` above every section now, with a member picker defaulting to the
          viewer's own list, replacing the old per-section "add to my list" form.
    - Date formatting:
        - [x] Change the default date picker format to "13 SEP 2026" style (day, abbreviated month, year). Shipped as
          "13 Sep 2026" (title case, matching the app's English UI) via a new `DateDisplayContext` + `formatMeetingDate`
          util, applied to the Meetings table and the Watchlist's "move to meeting" picker.
            - [x] Add a setting for it, can be 13 Sep 2026 or 2026-09-13 — a nav-bar icon toggle next to the theme/photo
              toggles, `localStorage`-persisted like those.
    - Meetings (table page):
        - [x] Add a visual indicator for the current week's meeting — a small "This week" calendar-icon badge next to
          the date (`isCurrentWeek`, Monday-Sunday).
          - [x] Remove icon, add a slight focus coloration so it is clear — dropped `CurrentWeekBadge`/`TodayIcon`
            entirely; the whole row now tints with MUI's `action.focus` token instead (`currentWeekBg`), across
            all four places a meeting's date renders (the drop-row, the inline series-label row, and the first
            `MovieRow`/`EpisodeRow` of a block) -- `action.selected` (hover) still wins over it when both apply.
        - [x] Change the date format shown in the Meetings table — same `DateDisplayContext` fix as above.
        - [x] Change the IMDB link icon to the actual IMDB logo/icon (same ask as Watchlist above) — same shared
          `ImdbIcon` fix.
        - [x] Remove the dashed border around each member's rating block — dropped entirely once at least one rating
          is set (the fill color alone defines the box then); kept dashed only for a fully-unrated box, since it
          would otherwise be invisible with nothing to click.
        - [x] Fix rating text overflowing its box (e.g. "Excepcional" exceeds the box's edges) in Description fill mode.
            - [x] Suggestion: Also allow for it to be inside gradient, not only on the solid color — implemented: the
              color fill is now a single background gradient, with the two text labels laid out as a fixed 50/50 split
              on top (always the full half-width, gradient band included), instead of shrinking with the blend percent.
        - [x] Adjust the message/icon shown for a week with no movie — stop showing the "Nothing picked yet" text.
          Removed outright rather than reworded (CLAUDE.md's Schedule Model already documents an empty future slot as
          expected, not a gap worth flagging).
        - [x] Improve/clean up the link from a Meetings row to the meeting detail page — the date link only existed on
          an empty meeting's row; now every meeting's date links to its detail page consistently, pick or no pick.
    - Meeting detail page:
        - [x] Remove the "assigned member" display at the meeting level — it was redundant with each movie's own
          "Chosen by" (a merged meeting can have several different choosers anyway).
        - [x] Remove the empty-session info block — same call as the Meetings table's own empty-slot message.
        - [x] Increase the poster size in the movie list on this page — 64px collapsed (was 32px).
        - [x] Clicking a movie in the list should expand that movie's own block and enlarge the same poster further,
          rather than adding a separate/new poster. Replaced the old Accordion (which really did render two
          separate `<img>`s, summary + details) with one poster element whose width grows on expand (220px).
            - [x] On mobile portrait mode, keep a row just for the poster — responsive Stack, column below `sm`.
        - [x] Add line breaks between each piece of textual info shown next to the banner/poster — Director/Runtime/
          Genre each on their own line now, inside the expanded section.
            - [x] First line is user photo, title, country flags — chooser's `MemberBadge` + title +
              `CountryFlags`, plus the existing year/rating/language chips and IMDB link.
        - [x] Move the action buttons to sit above the poster.
        - [x] Turn the custom-title feature into an icon; editing the title happens in a modal instead of inline.
        - [x] Turn the watch-link feature into an icon; editing the link happens in a modal instead of inline.
        - [x] Below the poster, add the viewer's own photo plus a rating icon next to it — the icon should stay visible
          even after a rating has been given, so it can still be used to edit the existing rating. Also fixed a real
          gap while wiring this up: `RatingForm` was never actually pre-filled from an existing review before.
        - [x] Remove the "other meeting" button — folded into the Reschedule/Swap/Merge icon+modal below.
        - [x] Turn the add movie/series action into an icon that opens a modal.
        - [x] Turn the delete action into an icon that opens a modal — a confirm dialog now, not a bare button click.
        - [x] Turn the swap fields into an icon, with the swap performed inside a modal — bundled with Postpone/Merge
          into one "Reschedule, swap, or merge" icon+dialog, since they already shared the same target-meeting state.
        - [ ] In the movie block's background, try a gradient built from the poster's own colors.

- [ ] Member-color and language-preference PATCHes raise the same "one action per click" question the movie/episode
  rating endpoints already answered (a per-field PATCH rather than a full overwrite) — still unresolved.

- [x] Rating-save code-review leftovers (the optimistic-update work itself shipped — see CLAUDE.md's RatingScale
  section; these are the lower-stakes findings from reviewing it, deliberately not folded in blind):
  - [x] The capture-previous/optimistic-patch/rollback dance is hand-inlined separately in
    `MovieRow.handleSaveRating`/`EpisodeRow.handleSaveRating`, and `RatingForm.tsx`'s 4 call sites use a
    completely different, non-optimistic pattern — worth its own pass to extract one reusable optimistic-save
    hook. Resolved by going further than originally scoped here: rather than extracting a shared hook for the two
    patterns, `RatingForm.tsx` is gone entirely -- every rating control (Movie/Episode/Season/Series, meeting
    table included) now shares `InlineRatingEditor`'s own popover (quality/sentiment save immediately on change,
    comment has its own Save button). Series/Season gained `GET .../review` (was missing entirely -- their forms
    always started blank) plus quality/sentiment auto-save built on the combined PUT endpoint, since neither has a
    split PATCH like Movie/Episode.

- [ ] Give a friend read-only, live access to the DB data — two options discussed, not yet implemented:
  - Easiest, no infra change: share the club via the existing public visualization view
    (`is_publicly_viewable` + per-member `reviews_public`/`watchlist_public` opt-ins, see the entry above) and
    just send her the `/public/{clubId}` link.
  - If she actually wants raw SQL/table access instead: a dedicated read-only Postgres role
    (`friend_readonly`, `GRANT SELECT` only) plus a restricted unix user on the EC2 box reachable only via SSH
    key, locked down with `permitopen="127.0.0.1:5432"` so the tunnel can't reach anything else on the box/VPC.
    Needs real infra changes first:
    - `security.tf`'s `ssh_allowed_cidr` is a single fixed CIDR (your own `/32`) — needs to become a list
      (`ssh_allowed_cidrs`) to admit her IP too.
    - Postgres isn't published on the host at all in prod (`infra/templates/docker-compose.yml.tpl`'s `db`
      service has no `ports:`, unlike the dev `docker-compose.yml`) — needs `"127.0.0.1:5432:5432"` added so an
      SSH tunnel has something on the host to forward to (loopback-only, never the public interface).
    - The restricted unix user/`authorized_keys` entry itself can't go through `user_data.sh.tpl` for the
      *current* instance — that script only runs on first boot (`ec2.tf` deliberately ignores `user_data`
      changes on an already-running instance) — so it'd need to be set up by hand over an existing SSH session,
      with the same steps added to the template separately if it should also survive a future instance
      replacement.

# Stretch goals (only start after asked)

- [ ] Drag-and-drop on mobile — meetings table uses `@dnd-kit` (desktop mouse drag works), but touch drag doesn't
  activate (`TouchSensor` never fires under emulated touch). Watchlist's own drag-and-drop hasn't been touch-tested
  either.
- [ ] Rectangular (flat) country flags instead of the emoji ones — needs a real flag-icon library (e.g. `flag-icons`)
  swapped in for `countryFlag()` (`frontend/src/utils/country.ts`), which currently renders Unicode
  regional-indicator emoji.
- [ ] Make import async with a loading state on the meeting list; prioritize movies/series first, then episodes,
  then directors.
- [ ] Spot EC2 instead of on-demand — revisit if/when the current free-tier credit covering `BoxUsage:t4g.small`
  runs out. Checked via Cost Explorer (`aws ce get-cost-and-usage`, filtered to `EC2: Running Hours`): the
  instance-hours themselves are genuinely billing $0 right now (finalized, not a reporting lag), so switching to
  Spot today wouldn't save anything — held off for that reason, not because it's hard.
  - Design simpler than originally assumed, worth remembering next time: a *persistent* Spot request with
    `instance_interruption_behavior = "stop"` (not `terminate`) needs no "launch a replacement and repoint the
    Elastic IP" machinery at all — AWS stops and later restarts the *same* instance (same instance id, same EBS
    volumes, same EIP association), and `aws_eip.app`'s own comment already documents that the IP survives a
    stop/start cycle, since that's the exact same mechanism. Just add an `instance_market_options { market_type =
    "spot"; spot_options { instance_interruption_behavior = "stop"; spot_instance_type = "persistent" } }` block
    to `aws_instance.app`.
  - Real trade-off, not eliminated by the above: no automatic on-demand fallback while Spot capacity is
    unavailable — the app is just down until AWS resumes the instance (usually fast for t4g.small, not
    guaranteed). Converting the existing on-demand instance to Spot also isn't in-place — purchase option is set
    at launch, so Terraform has to destroy and recreate the instance, with real downtime during the switch itself
    (a silver lining: that reruns `user_data` fresh, so backups/CloudWatch logs would auto-configure instead of
    needing another manual backfill like this session's).
- [ ] Analyse going IPv6-only on the EC2 instance to drop AWS's flat public-IPv4 charge (~$0.12/day, confirmed via
  `samples/costs.csv`'s daily "VPC" line item — $0.005/hr since AWS's Feb 2024 pricing change, applies regardless
  of whether the IP is an Elastic IP or just auto-assigned). Real trade-off already identified, not yet resolved:
  the API would only be reachable over IPv6, and some club members' networks (older ISPs, some mobile carriers,
  corporate networks) may be IPv4-only and would simply be unable to reach it at all — not slower, just broken.
  Also needs confirming TMDB/OMDb's APIs are themselves IPv6-reachable for the backend's own outbound calls, and
  moving `ssh_allowed_cidr` to an IPv6 CIDR. Initial read: for a small friend-group app, ~$43/year isn't worth a
  real chance of breaking access for someone — but worth actually checking members' connectivity before deciding.

- [ ] Make color selector more inclusive, should allow for a certain range of colors. Grill me
    - Grilling so far: this is about widening `PastelColorPicker`'s fixed S60/L82 point, not accessibility/
      colorblindness. Confirmed goal: land close to the *existing* seeded palette colors (`DEFAULT_QUALITY_COLORS`/
      `DEFAULT_SENTIMENT_COLORS`, `ClubService.kt`), not full RGB freedom, and exclude both extremes (too
      heavy/saturated-dark, too light/washed-out).
    - Measured the actual HSL spread of both palettes to ground this (see published artifact from that session,
      `rating-scale-colors.html`): **Quality** (bold/dark) spans `L 23–51%`, nowhere near the picker's fixed 82% —
      only a lightness-widening reaches it. **Sentiment** (pastel) alone spans `S 31–100%` at an almost-unchanged
      `L 81–89%` — only a saturation-widening reaches it. Neither single axis covers both scales; only opening both
      (a clamped 2D saturation×lightness square, not just a second slider) gets close to the full existing palette.
    - Open question, not yet answered: is Quality's darker/bolder range actually meant to be reachable through this
      same "inclusive" picker, or does this only need to cover Sentiment-style (pastel-family) colors, with Quality
      staying out of scope? That decides whether a single saturation-only slider is enough or the full 2D square is
      needed. Pick back up here next time.

- [ ] Personal ranking for series and seasons (movies ship first)
  - Per club, like movies: a series or season appears only when the club follows its series. Ratings stay global, so one rating shows in every club that follows the series.
  - Seasons have no `MediaItem` row (`MediaItemType` is MOVIE/SERIES/EPISODE), but series do. So use two tables, `personal_rank_series` referencing `Series` and `personal_rank_seasons` referencing `Seasons`, each with a real foreign key and cascade delete.
  - Episodes are out of scope.
