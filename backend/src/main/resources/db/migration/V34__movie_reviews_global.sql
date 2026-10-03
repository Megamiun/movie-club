ALTER TABLE member_movie_reviews
    ADD COLUMN movie_id uuid REFERENCES movies (id);

UPDATE member_movie_reviews mmr
SET movie_id = mm.movie_id
FROM meeting_movies mm
WHERE mmr.meeting_movie_id = mm.id;

-- A member who rewatched the same movie and rated it more than once now collapses to one row -- keep the review
-- tied to their most-recently-created pick (their most recent opinion), drop the older duplicate(s). There's no
-- createdAt on member_movie_reviews itself, so meeting_movies.created_at is the tiebreaker.
DELETE FROM member_movie_reviews mmr
WHERE EXISTS (
    SELECT 1
    FROM member_movie_reviews other
             JOIN meeting_movies mm_this ON mm_this.id = mmr.meeting_movie_id
             JOIN meeting_movies mm_other ON mm_other.id = other.meeting_movie_id
    WHERE other.movie_id = mmr.movie_id
      AND other.member_id = mmr.member_id
      AND mm_other.created_at > mm_this.created_at
);

ALTER TABLE member_movie_reviews
    ALTER COLUMN movie_id SET NOT NULL;

ALTER TABLE member_movie_reviews
    DROP CONSTRAINT member_movie_reviews_pkey;

ALTER TABLE member_movie_reviews
    DROP COLUMN meeting_movie_id;

ALTER TABLE member_movie_reviews
    ADD PRIMARY KEY (movie_id, member_id);
