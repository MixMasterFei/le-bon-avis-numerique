-- Catalogue extract for match.py: one film per line, 13 fields separated by « § »,
-- most-voted first (rn = rank). Read-only.
--
--   psql "$DIRECT_URL" -At -f scripts/quebec/catalogue.sql > catalogue.txt
--
-- Fields: rn, id, title, original_title, year, release_date, director,
-- tmdb_vote_count, expert_age_rec, official_rating, is_enriched, tmdb_id,
-- original_language. Tabs, newlines and « § » inside a value become spaces.
select concat_ws('§',
  rn::text,
  id::text,
  regexp_replace(title, '[\n\r\t§]', ' ', 'g'),
  coalesce(regexp_replace(original_title, '[\n\r\t§]', ' ', 'g'), ''),
  coalesce(extract(year from release_date)::int::text, ''),
  coalesce(release_date::date::text, ''),
  coalesce(regexp_replace(director, '[\n\r\t§]', ' ', 'g'), ''),
  coalesce(tmdb_vote_count::text, ''),
  coalesce(expert_age_rec::text, ''),
  coalesce(official_rating, ''),
  coalesce(is_enriched::text, ''),
  coalesce(tmdb_id::text, ''),
  coalesce(original_language, '')
)
from (
  select row_number() over (order by tmdb_vote_count desc nulls last, id) rn, *
  from media_items
  where type = 'MOVIE'
) f
order by rn;
