-- Migration 017: official ratings from other francophone regions (Québec first)
-- Table: media_regional_ratings
--
-- Applied in production on 19 Dec 2026 with Xavier's OK (Director), then
-- `npx prisma generate`. Plan: docs/roadmap/francophonie.md, item 2.
-- Loaded the same day: 3,288 Québec rows (films only), 805 of them with a
-- local_title. Loader and checks: scripts/quebec/README.md.
--
-- One row per (title, region): the official classification of that title in
-- another francophone region, as published by the body that issues it. France
-- stays on media_items.official_rating (CNC / Arcom codes); this table never
-- holds a French rating.
--
-- Québec (region 'QC', body 'MCC'): Québec's culture ministry (named
-- « ministère de la Culture et des Communications » in the dataset, « ministère
-- de la Culture, du Patrimoine, des Communications et de la Langue française »
-- on the répertoire in Dec 2026) classifies every feature film shown in Québec.
-- The fiche says « classement officiel » and links the film's page in the
-- répertoire (source_url), so a renaming never makes the page wrong.
-- Source: its open dataset « Classement des long-métrages diffusés sur le
-- territoire québécois » on Données Québec, licence CC0 (public domain),
-- decisions up to 17 Feb 2025. Ratings: 'G' (Général), '13', '16', '18'
-- (« … ans et plus »). Indications (0–2 per film): ENF (pour enfants),
-- DEC (déconseillé aux jeunes enfants), VIO (violence), HOR (horreur),
-- VUL (langage vulgaire), ERO (érotisme), SEX (sexualité explicite).
--
-- local_title: the title used in that region, with accents and capitals
-- restored (the source file is upper case without accents). NULL when it is
-- the same title as ours, or a near variant, so the fiche shows no title.
-- source_title keeps the source's upper-case spelling next to it, with one
-- normalisation: an article the source puts last (« FAMILLE ADDAMS, LA ») is
-- moved to the front (3 rows). local_title spells exactly the same letters as
-- source_title, accents, case and spacing aside.
--
-- match_method records how the title was matched to the source row:
--   title_year_director    — same title, year ± 1, same director;
--   partial_title_director — same director, year ± 1, overlapping title;
--   reviewed               — uncertain match checked by hand.
-- An age is never written here: these are official ratings, shown as such.
--
-- Rows go with their title (ON DELETE CASCADE).
--
-- Rollback: DROP TABLE IF EXISTS "media_regional_ratings";

CREATE TABLE IF NOT EXISTS "media_regional_ratings" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "media_id" TEXT NOT NULL,
  "region" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "rating" TEXT NOT NULL,
  "indications" TEXT[] NOT NULL DEFAULT '{}',
  "local_title" TEXT,
  "source_title" TEXT,
  "source_id" TEXT NOT NULL,
  "source_url" TEXT,
  "decision_date" DATE,
  "dataset" TEXT NOT NULL,
  "match_method" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

  CONSTRAINT "media_regional_ratings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "media_regional_ratings_region_check" CHECK ("region" IN ('QC')),
  CONSTRAINT "media_regional_ratings_qc_check" CHECK (
    "region" <> 'QC' OR (
      "body" = 'MCC'
      AND "rating" IN ('G', '13', '16', '18')
      AND "indications" <@ ARRAY['ENF', 'DEC', 'VIO', 'HOR', 'VUL', 'ERO', 'SEX']::TEXT[]
    )
  ),
  CONSTRAINT "media_regional_ratings_method_check" CHECK (
    "match_method" IN ('title_year_director', 'partial_title_director', 'reviewed')
  ),
  CONSTRAINT "media_regional_ratings_local_title_length" CHECK (
    "local_title" IS NULL OR char_length("local_title") BETWEEN 1 AND 300
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS "media_regional_ratings_media_region_key"
  ON "media_regional_ratings" ("media_id", "region");

-- Title search reads the regional titles.
CREATE INDEX IF NOT EXISTS "media_regional_ratings_local_title_idx"
  ON "media_regional_ratings" ("local_title") WHERE "local_title" IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'media_regional_ratings_media_id_fkey'
  ) THEN
    ALTER TABLE "media_regional_ratings"
      ADD CONSTRAINT "media_regional_ratings_media_id_fkey"
      FOREIGN KEY ("media_id") REFERENCES "media_items"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Same posture as every other public-schema table: RLS on, no policy, so
-- nothing reaches it over PostgREST. Prisma connects as the owner (postgres),
-- which bypasses RLS (relforcerowsecurity = false).
ALTER TABLE "media_regional_ratings" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "media_regional_ratings" FROM anon, authenticated;
