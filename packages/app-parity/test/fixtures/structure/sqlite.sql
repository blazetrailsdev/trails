CREATE TABLE IF NOT EXISTS "schema_migrations" ("version" varchar NOT NULL PRIMARY KEY);
CREATE TABLE IF NOT EXISTS "authors" ("id" integer PRIMARY KEY AUTOINCREMENT NOT NULL, "name" varchar NOT NULL, "slug" varchar(80) DEFAULT 'it''s', "bio" text COLLATE "NOCASE", "on" boolean DEFAULT FALSE NOT NULL, "rating" decimal(5,2) DEFAULT 1.5, "created_at" datetime(6) NOT NULL, "updated_at" datetime DEFAULT CURRENT_TIMESTAMP, "prefs" json DEFAULT '{}', "lower_name" varchar GENERATED ALWAYS AS (lower("name")) STORED);
CREATE TABLE IF NOT EXISTS "books" ("id" varchar NOT NULL PRIMARY KEY, "author_id" bigint NOT NULL, CONSTRAINT "fk1" FOREIGN KEY ("author_id") REFERENCES "authors" ("id") ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED, CONSTRAINT c CHECK (author_id > 0));
CREATE TABLE IF NOT EXISTS "taggings" ("book_id" integer NOT NULL, "tag_id" integer NOT NULL, PRIMARY KEY ("book_id", "tag_id"));
CREATE UNIQUE INDEX "i1" ON "authors" (lower("name"));
CREATE INDEX "i2" ON "authors" ("rating" DESC, "name") WHERE "on" = 1;
CREATE VIRTUAL TABLE searches USING fts5(title, tokenize='porter')
/* searches(title) */;
CREATE TABLE IF NOT EXISTS 'searches_idx'(segid, term, pgno, PRIMARY KEY(segid, term)) WITHOUT ROWID;
CREATE VIEW v AS SELECT id FROM authors;
CREATE TRIGGER trg AFTER INSERT ON authors BEGIN UPDATE authors SET slug = CASE WHEN 1 THEN 2 ELSE 3 END; DELETE FROM books; END;
INSERT INTO "schema_migrations" (version) VALUES ('20260203040506');
