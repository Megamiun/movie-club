CREATE TABLE personal_rank_movies
(
    club_id    UUID    NOT NULL REFERENCES clubs (id) ON DELETE CASCADE,
    member_id  UUID    NOT NULL REFERENCES members (id) ON DELETE CASCADE,
    movie_id   UUID    NOT NULL REFERENCES movies (id) ON DELETE CASCADE,
    position   INTEGER NOT NULL,
    PRIMARY KEY (club_id, member_id, movie_id)
);

CREATE INDEX personal_rank_movies_order_idx ON personal_rank_movies (club_id, member_id, position);
