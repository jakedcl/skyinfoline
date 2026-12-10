-- 0002 workflow: where AI agents and people propose new buildings and new facts.
--
-- Rule: nothing here is shown on the site and nothing here changes the catalog. Agents write PROPOSALS
-- into these tables. A reviewer accepts or rejects them, and accepted work is then written into the
-- catalog/*.jsonl files through a normal pull request. These tables deliberately have no foreign keys
-- into the catalog tables, so reloading the catalog from JSONL never touches review history.

-- One row per agent session (or script run). Everything an agent proposes points back to its run.
create table agent_runs (
  id          bigserial primary key,
  agent       text not null,                       -- short name, e.g. 'photo-review', 'building-intake'
  model       text,                                -- which AI model or tool did the work
  purpose     text,
  status      text not null default 'running' check (status in ('running','succeeded','failed','cancelled')),
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  notes       text
);

-- The work queue. Agents ask for the next open task instead of choosing for themselves.
create table tasks (
  id           bigserial primary key,
  kind         text not null check (kind in ('add_building','verify_building','enrich_field','find_photo','fix_data')),
  building_id  text,                               -- null for add_building
  field        text,                               -- for enrich_field: what to fill (see docs/DATABASE.md)
  payload      jsonb not null default '{}'::jsonb, -- anything the agent needs (a lead, a link, a hint)
  priority     integer not null default 100,       -- lower number = do sooner
  status       text not null default 'open' check (status in ('open','claimed','done','blocked','wont_do')),
  dedupe_key   text not null,                      -- stops the same job being queued twice
  claimed_by   bigint references agent_runs(id),
  claimed_at   timestamptz,
  completed_at timestamptz,
  result_note  text,
  created_at   timestamptz not null default now()
);
create unique index tasks_one_live_per_key on tasks (dedupe_key) where status in ('open','claimed');
create index tasks_queue_idx on tasks (status, priority, id);
create index tasks_building_idx on tasks (building_id);

-- A building an agent thinks should be in the catalog. It is matched against existing buildings first
-- (see match_building) so the same building is not added twice.
create table candidates (
  id                 bigserial primary key,
  run_id             bigint references agent_runs(id),
  name               text not null,
  address            text,
  borough            text,
  bin                text,                          -- NYC Building Identification Number
  bbl                text,                          -- NYC borough-block-lot
  point              geometry(Point, 4326),
  built_year         integer,
  building_type      text,
  source_id          text,                          -- must be a source in the registry, or give new_source
  new_source         jsonb,                         -- a source not yet in the registry (title, owner, url, reuse)
  source_url         text,
  locator            text,
  quote              text,                          -- the supporting text, kept short
  extra              jsonb not null default '{}'::jsonb,
  match_status       text not null default 'unmatched'
                     check (match_status in ('unmatched','matched_existing','new_building','needs_review','rejected')),
  matched_building_id text,
  match_score        numeric,
  match_reason       text,
  review_note        text,
  reviewed_by        text,
  reviewed_at        timestamptz,
  created_at         timestamptz not null default now()
);
-- A BIN names exactly one building, so two live candidates cannot claim the same BIN.
create unique index candidates_live_bin_unique on candidates (bin) where bin is not null and match_status <> 'rejected';
create index candidates_status_idx on candidates (match_status);

-- One proposed fact: "building X has value V for field F, according to source S".
-- `field` is a JSON pointer into the building record in catalog/buildings.jsonl, for example
-- /dates/construction, /architecture/building_type, /people, /fun_facts.
create table proposed_claims (
  id           bigserial primary key,
  run_id       bigint references agent_runs(id),
  building_id  text,                               -- an existing building ...
  candidate_id bigint references candidates(id),   -- ... or a candidate not yet added
  field        text not null,
  value        jsonb not null,
  source_id    text,
  new_source   jsonb,
  locator      text,
  url          text,
  quote        text,
  confidence   text not null default 'medium' check (confidence in ('low','medium','high')),
  status       text not null default 'proposed' check (status in ('proposed','accepted','rejected','superseded')),
  review_note  text,
  reviewed_by  text,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (building_id is not null or candidate_id is not null),
  check (source_id is not null or new_source is not null)
);
create index proposed_claims_status_idx on proposed_claims (status);
create index proposed_claims_building_idx on proposed_claims (building_id);

-- A licensed photo an agent found, with the evidence tying it to the building.
create table photo_candidates (
  id             bigserial primary key,
  run_id         bigint references agent_runs(id),
  building_id    text not null,
  source_url     text not null,                    -- Commons file page, Openverse item, ...
  file_title     text,
  creator        text,
  license        text,
  license_url    text,
  depicted_date  text,
  identity_basis text,                             -- how the metadata ties it to THIS building (address, name, category, coordinates)
  verdict        text not null check (verdict in ('ok','maybe','reject')),
  reason         text,
  status         text not null default 'proposed' check (status in ('proposed','accepted','rejected','published')),
  reviewed_by    text,
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  unique (building_id, source_url)
);
create index photo_candidates_building_idx on photo_candidates (building_id);
create index photo_candidates_status_idx on photo_candidates (status, verdict);

-- One row per catalog load, so it is always clear what the tables were built from.
create table load_runs (
  id          bigserial primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  git_commit  text,
  counts      jsonb
);
