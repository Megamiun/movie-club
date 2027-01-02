# TODO

- [ ] Change watchlist meeting move to a dialog
  - [ ] Have an upper selection of Month Year
    - [ ] Open dialog on the one that has the next meeting without a contribution from the member
    - [ ] If the member is making changes in the last 5 minutes, try to reopen on his latest choice (on device)

- [ ] Add pagination to all list endpoints. You may pull everything, but prepare to use pagination structures

- [ ] Feedback from Camila Defensor (2026-09-13), grouped by area:
    - Watchlist:
        - [ ] Fix the meeting-selector icon on the Watchlist page — the arrow renders crooked/misaligned and it's
          visually bothersome. Investigated in a real browser (seeded local dev stack): the popup-indicator arrow
          is precisely centered in its button (28px button, 24px icon, 2px padding all sides) — not reproducible
          as-is. Left open pending a fresh repro (different browser/zoom/width?) rather than guessing at a fix for
          something that measures as correct.
        - [ ] In the movie block's background, try a gradient built from the poster's own colors.

- [ ] Member-color and language-preference PATCHes raise the same "one action per click" question the movie/episode
  rating endpoints already answered (a per-field PATCH rather than a full overwrite) — still unresolved.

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

- [ ] Test two episodes per row on the meeting page, on wide screens (`SeriesBlock`). Open episodes leave the right side
  empty, and a day with many of them gets very tall: 8 August 2026, with nine, is about 3,700 px at 1280 px wide.

- [ ] Prioritize posters in the club's preferred languages
  - Checked on 2027-01-02 against 394 local movies: 385 posters are already English, the club's only preferred language, so
    following `preferred_languages` alone would change almost nothing.
  - Following the title rule instead (the original language, unless the club ignores it, then the preferred ones) would
    change 46 posters, mostly Spanish (15) and Portuguese (13). Four more movies have no poster in their original language.
  - Open question: which of the two rules is wanted?
  - TMDB lists every poster with its language and region under `images`, which can be added to `append_to_response`, so it
    needs no extra requests. `poster_url` is global and the preference is per club, so store one poster per language on
    `MediaItem` and resolve it per club, like titles. Existing rows need a metadata refresh.

- [ ] Let members choose the poster of a movie or series
  - A choice wins over the language rule above, like a custom title does. TMDB often has dozens of posters per movie, so show
    them grouped by language.
  - It must be possible from the Watchlist too, not only from a meeting, so it can't be stored on the pick: a Watchlist entry
    may have none yet. Store it per club and `MediaItem`, so the choice carries over when the movie is scheduled.
  - Open question: on the Watchlist, can any member change it, or only the entry's owner?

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
  AWS Cost Explorer's daily "VPC" line item — $0.005/hr since AWS's Feb 2024 pricing change, applies regardless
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
