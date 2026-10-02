ALTER TABLE clubs
    ADD COLUMN is_publicly_viewable boolean NOT NULL DEFAULT FALSE;

ALTER TABLE club_members
    ADD COLUMN reviews_public boolean NOT NULL DEFAULT FALSE,
    ADD COLUMN watchlist_public boolean NOT NULL DEFAULT FALSE;
