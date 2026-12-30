\restrict pq6hUQ
SET statement_timeout = 0; SELECT pg_catalog.set_config('search_path', '', false);
CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public; COMMENT ON EXTENSION citext IS 'data type for case-insensitive character strings';
CREATE TYPE public.mood AS ENUM ('happy', 'sad'); CREATE FUNCTION public.f() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$; CREATE TABLE public.authors (
    id bigint NOT NULL, name character varying NOT NULL, email public.citext, slug character varying(80) DEFAULT 'it''s'::character varying, mood public.mood DEFAULT 'happy'::public.mood NOT NULL, tags text[] DEFAULT '{}'::text[] NOT NULL, scores integer[] DEFAULT '{1,2}'::integer[],
    prefs jsonb DEFAULT '{"a": [1]}'::jsonb, rating numeric(5,2) DEFAULT 1.5, tiny smallint DEFAULT '-1'::integer, active boolean DEFAULT true, total numeric(20,0) DEFAULT 12345678901234567890, free numeric DEFAULT 0, tags2 text[] DEFAULT ARRAY[]::text[], owner text DEFAULT CURRENT_USER, today date DEFAULT 'now'::date, balance money,
    seen_at timestamp with time zone, created_at timestamp(6) without time zone NOT NULL, updated_at timestamp without time zone DEFAULT now(), code character varying COLLATE pg_catalog."C", lower_name character varying GENERATED ALWAYS AS (lower((name)::text)) STORED
);
CREATE SEQUENCE public.authors_id_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1; ALTER SEQUENCE public.authors_id_seq OWNED BY public.authors.id;
CREATE TABLE public.books (
    id uuid DEFAULT gen_random_uuid() NOT NULL, author_id bigint NOT NULL, pages integer, during tstzrange, CONSTRAINT price_check CHECK (((pages > 0) OR (pages IS NULL)))
); CREATE TABLE public.events (id bigint NOT NULL, at timestamp(3) with time zone NOT NULL) PARTITION BY RANGE (at);
CREATE VIEW public.v AS SELECT id FROM public.authors; ALTER TABLE ONLY public.authors ALTER COLUMN id SET DEFAULT nextval('public.authors_id_seq'::regclass); ALTER TABLE ONLY public.authors ADD CONSTRAINT authors_pkey PRIMARY KEY (id); ALTER TABLE ONLY public.books ADD CONSTRAINT books_pkey PRIMARY KEY (id); ALTER TABLE ONLY public.books ADD CONSTRAINT uniq UNIQUE (author_id, pages) DEFERRABLE INITIALLY DEFERRED; ALTER TABLE ONLY public.books ADD CONSTRAINT no_overlap EXCLUDE USING gist (during WITH &&) WHERE ((pages > 1));
CREATE UNIQUE INDEX i1 ON public.authors USING btree (lower((name)::text)); CREATE INDEX i2 ON public.authors USING btree (tiny DESC, name) INCLUDE (slug) WHERE active; CREATE INDEX i3 ON public.authors USING gin (name public.gin_trgm_ops); CREATE TRIGGER trg BEFORE INSERT ON public.authors FOR EACH ROW EXECUTE FUNCTION public.f(); ALTER TABLE ONLY public.books ADD CONSTRAINT fk FOREIGN KEY (author_id) REFERENCES public.authors(id) ON UPDATE SET NULL ON DELETE CASCADE DEFERRABLE NOT VALID;
SET search_path TO "$user", public; INSERT INTO "schema_migrations" (version) VALUES ('20260203040506'), ('20260101000000');
