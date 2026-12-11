-- 0007_vocab.sql: normalized names (Phase 4, step 3).
--
-- The researched record (buildings.profile) keeps the text exactly as recorded. These tables map that text
-- onto one canonical entry per designer (person or firm), style, building type and use, so that
-- "McKim, Mead & White [Stanford White]" and "McKim, Mead & White" are the same firm. They are DERIVED:
-- scripts/build-vocab.mjs rebuilds them from the profiles plus the reviewed alias files in db/vocab/, so
-- nothing here is edited by hand.
create table catalog.vocab (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('designer', 'style', 'building_type', 'use')),
  canonical text not null,
  unique (kind, canonical)
);

-- Every spelling we have seen (lower-cased, punctuation-free key) points to one canonical entry.
create table catalog.vocab_alias (
  kind text not null,
  alias_key text not null,
  vocab_id bigint not null references catalog.vocab(id) on delete cascade,
  source text not null default 'rule' check (source in ('rule', 'curated')),
  primary key (kind, alias_key)
);

-- One row per mention of a term on a building, with the text as recorded and the entry it resolves to.
create table catalog.building_terms (
  building_id text not null references catalog.buildings(id) on delete cascade,
  kind text not null,
  position integer not null,
  raw_value text not null,
  vocab_id bigint references catalog.vocab(id),
  role text,                      -- for designers: architect, builder, landscape architect, engineer...
  qualifier text,                 -- attributed, alternative, early, late, original, altered, transitional...
  member_id bigint references catalog.vocab(id),   -- the individual named inside a firm, "Firm [Person]"
  primary key (building_id, kind, position)
);
create index on catalog.building_terms (vocab_id);
create index on catalog.building_terms (kind, vocab_id);

grant select on catalog.vocab, catalog.vocab_alias, catalog.building_terms to catalog_reader;
