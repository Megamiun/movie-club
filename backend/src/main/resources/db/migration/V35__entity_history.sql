CREATE TABLE entity_history
(
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id            UUID         NOT NULL REFERENCES clubs (id),
    entity_type        VARCHAR(32)  NOT NULL,
    entity_id          UUID         NOT NULL,
    subject_member_id  UUID REFERENCES members (id),
    field              VARCHAR(64)  NOT NULL,
    old_value          JSONB,
    new_value          JSONB,
    changed_by         UUID         NOT NULL REFERENCES members (id),
    changed_at         TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX entity_history_entity_idx ON entity_history (club_id, entity_type, entity_id, changed_at);
