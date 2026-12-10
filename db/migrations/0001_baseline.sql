-- 0001 baseline: the catalog tables (Postgres 17, Neon).
-- The catalog/*.jsonl files in this repo stay the source of truth. These tables are a
-- queryable copy loaded by scripts/load-catalog-db.mjs, so they can always be rebuilt.
-- Extensions: postgis (maps), vector (AI search, later), pg_trgm (fuzzy name search).
-- The migration runner (scripts/db-migrate.mjs) creates the `catalog` schema and sets the search path.

create extension if not exists postgis with schema public;
create extension if not exists vector with schema public;
create extension if not exists pg_trgm with schema public;

-- Where facts come from. One row per cited source (catalog/source-registry.jsonl).
create table sources (
  source_id text primary key,
  title     text not null,
  owner     text,
  url       text,
  reuse     text
);

-- One row per building (and, rarely, per "context entity" such as a district or viewpoint anchor).
-- The common fields are real columns so they can be filtered and indexed.
-- `profile` keeps the complete original record, so nothing is lost.
create table buildings (
  id                 text primary key,                    -- stable catalog ID, nyc-<uuid>. Never reused or merged.
  entity_kind        text not null default 'building' check (entity_kind in ('building','context')),
  name               text not null,
  borough            text,
  neighborhood       text,
  status             text,                                 -- standing, demolished, destroyed, under_construction, ...
  status_as_of       text,                                 -- YYYY, YYYY-MM or YYYY-MM-DD
  status_basis       text,
  era                text,
  built_year         integer,                              -- year of construction (or completion)
  built_approximate  boolean,
  demolished_year    integer,
  building_type      text,
  styles             text[],
  materials          text[],
  original_use       text[],
  current_use        text[],
  roof_height_ft     numeric,
  significance_tier  text,
  significance_tags  text[],
  significance_reason text,
  research_stage     text,
  point              geometry(Point, 4326),                -- map pin (longitude, latitude)
  point_method       text,
  point_accuracy_m   numeric,
  overview           text,                                 -- short written overview (empty until written)
  fun_facts          jsonb,                                -- list of facts, as in the catalog
  profile            jsonb not null                        -- the full original record
);
create index buildings_borough_idx   on buildings (borough);
create index buildings_status_idx    on buildings (status);
create index buildings_built_year_idx on buildings (built_year);
create index buildings_point_idx     on buildings using gist (point);
create index buildings_name_trgm_idx on buildings using gin (name gin_trgm_ops);
create index buildings_styles_idx    on buildings using gin (styles);

-- Every name a building is known by, including its canonical name, so one search covers all of them.
create table building_names (
  id          bigserial primary key,
  building_id text not null references buildings(id) on delete cascade,
  name        text not null,
  kind        text not null,                               -- canonical, designation, former_name, ...
  valid_from  text,
  valid_to    text
);
create index building_names_building_idx on building_names (building_id);
create index building_names_trgm_idx on building_names using gin (name gin_trgm_ops);

create table building_addresses (
  id          bigserial primary key,
  building_id text not null references buildings(id) on delete cascade,
  position    integer not null,
  text        text not null,
  kind        text,
  valid_from  text,
  valid_to    text
);
create index building_addresses_building_idx on building_addresses (building_id);
create index building_addresses_trgm_idx on building_addresses using gin (text gin_trgm_ops);

-- Outside IDs that identify a building: BIN, BBL, landmark numbers, museum tile numbers, ...
-- This is what lets new buildings be matched to existing ones without guessing.
create table building_identifiers (
  building_id text not null references buildings(id) on delete cascade,
  scheme      text not null,                               -- bin, bbl, lpc_lp, lpc_arc, oti_footprint, ten_tile
  value       text not null,
  source_id   text,
  primary key (building_id, scheme, value)
);
create index building_identifiers_lookup_idx on building_identifiers (scheme, value);

-- Provenance: which source supports which fields of a building.
-- `paths` lists the JSON pointers into the building record (for example /dates/construction).
create table evidence (
  id          bigserial primary key,
  building_id text not null references buildings(id) on delete cascade,
  source_id   text not null references sources(source_id),
  locator     text,
  url         text,
  source_date text,
  accessed_on date,
  paths       text[]
);
create index evidence_building_idx on evidence (building_id);
create index evidence_source_idx   on evidence (source_id);

-- Conflicting values that were kept side by side (for example two construction dates).
create table alternatives (
  id          bigserial primary key,
  building_id text not null references buildings(id) on delete cascade,
  path        text not null,
  value       jsonb,
  source_id   text,
  locator     text,
  reason      text
);
create index alternatives_building_idx on alternatives (building_id);

-- Timeline entries (designation, completion, opening, ...).
create table building_events (
  id               bigserial primary key,
  building_id      text not null references buildings(id) on delete cascade,
  position         integer not null,
  type             text,
  date_start       text,
  date_end         text,
  date_precision   text,
  date_approximate boolean,
  description      text
);
create index building_events_building_idx on building_events (building_id);

create table building_people (
  id          bigserial primary key,
  building_id text not null references buildings(id) on delete cascade,
  position    integer not null,
  name        text not null,
  role        text,
  date        jsonb
);
create index building_people_building_idx on building_people (building_id);
create index building_people_name_trgm_idx on building_people using gin (name gin_trgm_ops);

-- Links between buildings (replaced_by, integrates_adjacent, ...). to_id is not a foreign key because
-- a target can be a record kept out of the public site.
create table building_relationships (
  id          bigserial primary key,
  from_id     text not null references buildings(id) on delete cascade,
  to_id       text not null,
  type        text not null,
  description text,
  date        jsonb
);
create index building_relationships_from_idx on building_relationships (from_id);
create index building_relationships_to_idx   on building_relationships (to_id);

create table status_history (
  id                 bigserial primary key,
  building_id        text not null references buildings(id) on delete cascade,
  status             text not null,
  event              text,
  date_start         text,
  date_end           text,
  date_precision     text,
  date_approximate   boolean,
  date_role          text,
  is_catalog_summary boolean,
  basis              text,
  evidence           jsonb
);
create index status_history_building_idx on status_history (building_id);

-- Building outlines (footprints and historic outlines).
create table geometries (
  id          bigserial primary key,
  building_id text not null references buildings(id) on delete cascade,
  role        text,
  condition   text,
  geom        geometry(Geometry, 4326) not null,
  evidence    jsonb
);
create index geometries_building_idx on geometries (building_id);
create index geometries_geom_idx     on geometries using gist (geom);

-- Photos. `position` is the order in catalog/building-photos.jsonl; position 0 is the lead photo.
-- The image files live in Cloudflare R2; `path` is their public URL.
create table photos (
  id                    bigserial primary key,
  building_id           text not null references buildings(id) on delete cascade,
  position              integer not null,
  kind                  text not null,                     -- modern, tax_1940s, tax_1980s
  source_url            text not null,
  title                 text,
  creator               text,
  credit                text,
  rights                text,
  license_url           text,
  depicted_start        text,
  depicted_end          text,
  depicted_precision    text,
  depicted_approximate  boolean,
  path                  text not null unique,
  width                 integer,
  height                integer,
  alt                   text,
  caption               text,
  changes               text,
  unique (building_id, position)
);
create index photos_building_idx on photos (building_id);

-- Records deliberately kept off the public site (catalog/holds.json).
create table holds (
  building_id text primary key,
  name        text,
  reason      text not null
);

create table viewpoints (
  id          text primary key,
  name        text,
  kind        text,
  description text,
  data        jsonb not null
);

-- Convenience view: each building's lead photo.
create view lead_photos as
  select distinct on (building_id) * from photos order by building_id, position;
