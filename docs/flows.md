# Movie Club Architecture & System Flows

## 1. Auth Flows

### Invite → Register → Login

Accounts can only be created through an invite from an existing member.

#### Step 1: Invite
A logged-in member invites someone by email. The server creates a bare member record and returns a one-time token.

```http
POST /auth/invite
Authorization: Bearer <jwt>
Content-Type: application/json

{ "email": "carol@example.com" }
```
*Response (201 Created):*
```json
{
  "memberId": "a1b2c3d4-...",
  "inviteToken": "550e8400-e29b-41d4-a716-446655440000"
}
```

#### Step 2: Register
The recipient opens the link and submits name and password to consume the token.

```http
POST /auth/register
Content-Type: application/json

{
  "inviteToken": "550e8400-e29b-41d4-a716-446655440000",
  "name": "Carol",
  "username": "carol",
  "password": "hunter2"
}
```
*Response (201 Created):*
```json
{
  "token": "<jwt>",
  "member": {
    "id": "a1b2c3d4-...",
    "name": "Carol",
    "username": "carol",
    "email": "carol@example.com",
    "isSiteAdmin": false,
    "photoUrl": null
  }
}
```

#### Step 3: Login
Subsequent logins require email and password.

```http
POST /auth/login
Content-Type: application/json

{ "email": "carol@example.com", "password": "hunter2" }
```

---

## 2. Club & Member Administration

### Club Creation & Member Management
1. **Create Club**: `POST /clubs` (Creator becomes `ADMIN`, default rating scales are initialized).
2. **Add Member**: `POST /clubs/{clubId}/members` (Requires `memberId` and `role` - `MEMBER` or `ADMIN`).
3. **Change Role**: `PATCH /clubs/{clubId}/members/{memberId}` with `{ "role": "ADMIN" }`.
4. **Member Color**: `PATCH /clubs/{clubId}/members/{memberId}/color` with `{ "color": "#E1BEE7" }` (used for badge avatars and UI indicators).
5. **Rotation Order**: `PUT /clubs/{clubId}/rotation` with `{ "memberIds": ["<id1>", "<id2>"] }` (determines meeting assignment order).

### Language Preferences & Title Resolution
Clubs maintain preferred and ignored language preferences.
```http
PATCH /clubs/{clubId}/language-preferences
Authorization: Bearer <jwt>
Content-Type: application/json

{
  "preferredLanguages": ["pt-BR", "en"],
  "ignoredLanguages": ["fr"]
}
```
*Language codes can be bare ISO 639-1 (`pt`, `en`) or region-qualified (`pt-BR`, `pt-PT`).*

#### Title Resolution Logic (`resolveTitle`, runs in the frontend):
1. **Custom Title**: If `displayTitlePreference` is `CUSTOM` and `customTitle` exists, use it.
2. **Original Title**: If the original's `originalLanguage` is not in `ignoredLanguages` (or is unknown), use `originalTitle`.
3. **Selected Language**: If `displayTitlePreference` is `LANGUAGE` and a translation matches `displayLanguageCode`, use it.
4. **Preferred Languages**: Try `preferredLanguages` in rank order. The first matching translation wins. A region-qualified entry (`pt-BR`) matches only that region.
5. **Fallback**: Use `originalTitle`.

---

## 3. Rating Scale & Option Customization

Clubs have customizable rating scales (e.g. Quality and Sentiment).

1. **Get Rating Scales**: `GET /clubs/{clubId}/rating-scales`
2. **Update Option**: `PATCH /clubs/{clubId}/rating-options/{optionId}` with `{ "label": "Masterpiece", "color": "#81C784" }`
3. **Add Option**: `POST /clubs/{clubId}/rating-scales/{scaleId}/options` with `{ "label": "Okay", "color": "#FFF176" }` (an optional `emoji` is accepted too).
4. **Reorder Options**: `PUT /clubs/{clubId}/rating-scales/{scaleId}/order` with `{ "optionIds": ["id1", "id2"] }`
5. **Delete Option (with Re-assignment)**:
   ```http
   DELETE /clubs/{clubId}/rating-options/{optionId}?reassignToOptionId={replacementOptionId}
   Authorization: Bearer <jwt>
   ```

---

## 4. Meetings & Pick Management

Meetings anchor movies and series episode picks.

1. **Create Meeting**: `POST /clubs/{clubId}/meetings` with `{ "date": "2026-04-15", "assignedMemberId": "<id>" }`.
2. **Pick Movie**: `POST /meetings/{meetingId}/movies` with `{ "imdbUrlOrId": "tt4857264" }`, `{ "tmdbId": "324857" }`, or `{ "fromWatchlistEntryId": "<id>" }` to schedule a Watchlist entry (any club member may do this, even from someone else's list).
3. **Pick Episode**: `POST /seasons/{seasonId}/episodes` with `{ "number": 1, "title": "Pilot", "meetingId": "<id>" }` or assign existing via `POST /episodes/{episodeId}/meetings/{meetingId}`.
4. **Move Pick**:
   - Move Movie: `PATCH /movies/{movieId}` with `{ "meetingId": "<targetId>" }` (same PATCH used for custom
     title/display preference/watch link edits — which meeting a pick belongs to is just another field).
   - Unassign Episode: `DELETE /episodes/{episodeId}/meetings/{meetingId}`
5. **Swap Meetings**: `POST /meetings/{meetingId}/swap/{otherMeetingId}` (swaps assigned members).
6. **Merge Meetings**: `POST /meetings/{meetingId}/merge/{fromMeetingId}` (transfers picks and deletes empty meeting).

---

## 5. Metadata & Bulk Imports

1. **Refresh Metadata**:
   - `POST /media-items/{mediaItemId}/refresh-metadata` — consolidated route for Movie and Series (dispatches on
     the MediaItem's own type).
   - `POST /episodes/{episodeId}/refresh-metadata` — Episode keeps its own dedicated route, since a
     never-yet-refreshed episode has no `mediaItemId` yet for the consolidated route to address.
2. **Bulk TV Season Import**:
   - `POST /series/{seriesId}/import-seasons` (fetches all seasons and episode metadata from TMDB in bulk).
3. **CSV Imports**:
   - `POST /clubs/{clubId}/import` (`multipart/form-data`) with `type` set to `movies`, `series`, `reserve` (watchlist), or `comments`. Several `file` parts can be sent in one request.

---

## 6. Watchlist Backlog

Each club maintains a shared backlog/watchlist for suggestions.

1. **Add Entry**: `POST /clubs/{clubId}/watchlist` with `{ "type": "MOVIE", "tmdbId": "324857" }`, optionally with `"memberId"` to add to another member's list. Added by TMDB search only, no freeform/manual title entry.
2. **List Entries**: `GET /clubs/{clubId}/watchlist`
3. **Reorder Entry**: `PATCH /watchlist/{entryId}` with `{ "position": 2 }` (a target index; every sibling between
   the old and new position shifts in the same call).
4. **Delete Entry**: `DELETE /watchlist/{entryId}`

---

## 7. Site Admin Operations

System-wide administrative endpoints (accessible to site admins):

1. **List Users**: `GET /admin/users`
2. **List Media Items**: `GET /admin/media-items`
3. **Trigger Metadata Refresh**: `POST /admin/metadata-refresh` (runs the same sweep as the nightly job on demand).

---

## 8. Personal Ranking

Each member can order the movies they have rated, per club. Only placed movies are stored. Rated but unplaced movies are
listed after them, ordered by estimate (quality × sentiment). Unrated movies never appear.

1. **Get Ranking**: `GET /clubs/{clubId}/members/{memberId}/ranking/movies` (anonymous viewers only see members who opted into public reviews).
2. **Place or Move**: `PATCH /clubs/{clubId}/ranking/movies/{movieId}` with `{ "position": 0 }` (0-based, clamped to the list). Rejected for an unrated movie. Returns `204`.

## 9. Member Profile

`GET /members/{memberId}/profile` returns the member's top four placed movies, visible to the member or to anyone who
shares a club with them. The dashboard's member cards show the same data.

## 10. Club Dashboard

`GET /clubs/{clubId}/dashboard` returns the stats behind the club's dashboard page, including a per-member filter.

## 11. Public Visibility

1. **Club**: `PATCH /clubs/{clubId}/public-visibility` (admin only) with `isPubliclyViewable`.
2. **Member opt-ins**: `PATCH /clubs/{clubId}/members/{memberId}/reviews-public` and `.../watchlist-public`.

Anonymous readers see only what these settings expose. See CLAUDE.md's `ReadScope` for the rule.
