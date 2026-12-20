-- MHS migration 2026-12-12 - class chat and stream chat
--
-- A class room (for example S1) and a stream room (for example S1A) let a whole
-- class talk in one place. The room key is always worked out on the server from
-- the signed-in account, so nobody can read another class.

CREATE TABLE IF NOT EXISTS class_messages (
    id          SERIAL PRIMARY KEY,
    room        VARCHAR(20)  NOT NULL,
    room_key    VARCHAR(40)  NOT NULL,
    sender_id   VARCHAR(64)  NOT NULL,
    sender_name VARCHAR(160) NOT NULL,
    sender_role VARCHAR(40)  NOT NULL,
    message     TEXT         NOT NULL,
    created_at  TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_class_messages_room
    ON class_messages (room, room_key, created_at DESC);
