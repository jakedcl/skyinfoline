#!/usr/bin/env node
// Prints a one-screen summary: how complete the catalog is and what is waiting for review.
//   NEON_DATABASE_URL=... node scripts/db-status.mjs
import { connect } from "./lib/neon-sql.mjs";

const { sql } = connect();
const show = async (title, q) => {
  const { rows } = await sql(q);
  console.log(`\n${title}`);
  if (!rows.length) return console.log("  (none)");
  for (const r of rows) console.log("  " + Object.values(r).join("  "));
};

await show("Last catalog load (id, when, commit)", "select id, finished_at::date, git_commit from catalog.load_runs order by id desc limit 1");
await show("Catalog completeness (buildings / with photo / with architect / with map point / avg depth score of 10)",
  `select count(*) as buildings, count(*) filter (where has_photo) as photos, count(*) filter (where has_architect) as architects, count(*) filter (where has_point) as points, round(avg(depth_score),1) as depth from catalog.building_coverage`);
await show("Open work queue by kind", "select kind, count(*) from catalog.tasks where status = 'open' group by 1 order by 2 desc");
await show("Claimed (in progress) tasks", "select kind, count(*) from catalog.tasks where status = 'claimed' group by 1");
await show("New building candidates waiting", "select match_status, count(*) from catalog.candidates group by 1 order by 2 desc");
await show("Proposed facts waiting for review", "select confidence, count(*) from catalog.proposed_claims where status = 'proposed' group by 1");
await show("Photo candidates waiting for review", "select verdict, count(*) from catalog.photo_candidates where status = 'proposed' group by 1");
