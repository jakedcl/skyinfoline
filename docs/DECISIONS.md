# Decisions

What SkyInfoLine is for, what has been decided, and what you may decide yourself. Each decision names where it came from. **Proposed** means an agent inferred it from past work and Jake hasn't confirmed it: follow it, but don't treat it as settled.

## What the site is
- A sourced guide to New York City's buildings, for looking things up and for exploring. Non-commercial, made for Jake and friends, and public. (Jake)
- Two main sections: **Map** (`/`) and **Browse**. (#88)
- Every building in the catalog gets a page. Some are rich and some sparse, and there are no lesser tiers. (Roadmap)

## What wins when goals conflict
**Proposed** order, based on past choices:
1. **Accurate and sourced** over complete. A gap is better than a guess.
2. **Free to run** over convenient.
3. **Stable** IDs and URLs over tidier ones.
4. **Fast** on a phone over richer visuals.
5. **Extending what exists** over adding a page, map or library.

## Look and voice
- **Playful look, plain words.** The look is ink outlines, flat bright colors and chunky buttons (`src/app/playful.css`). The writing states facts simply. (#88; Jake)
- **No hype or listicle framing.** Jake removed the Top 100 page and the "buildings everyone knows" section as corny. (#60)
- Say when something is approximate, reported or unknown.

## Decided
| Decision | Why | From |
| --- | --- | --- |
| Neon `main` is the source of truth, and `catalog/*.jsonl` is an export | One place to change data, with an audit log | Roadmap, Phase 3 |
| The site builds from a snapshot and never queries the database | Fast static pages, no cost per visit, and it stays up if Neon is down | Roadmap, Phase 2 |
| Search runs in memory, not in Postgres | Fast enough, with no network hop | Roadmap, Phase 2 |
| Official data never overwrites a researched value | A person reviews each conflict | Roadmap, Phase 4 |
| Agents propose and a person approves | An agent can't accept its own work | `docs/DATABASE.md` |
| Approve the rules for bulk data, not each row | Row-by-row review doesn't scale | Roadmap, Phase 4 |
| A photo leads a building only if its metadata names that building | Vision checks got the building wrong about 40% of the time | `docs/PHOTOS.md` |
| No owner or applicant names from public datasets | They can identify private people | Roadmap, Phase 4 |
| The home map uses our own NYC 3D tiles, with OpenFreeMap as the basemap | Reliable selection of a whole building | #82 |
| Zoomed out, the home map is a toy city: oversized real building shapes instead of dots, showing the leading building of each area and more as you zoom in | Thousands of dots were a mess | Jake, Dec 30 2026 |
| Viewing spots are calculated for any building, and shown as light the building casts down on the streets that can see it | A short hand-picked list wasn't useful | Jake |
| The home map becomes one playground: drop a little person on a street to look around, and light up a building to see where it shows. He is the only button for looking around, labeled "Fly", and he sits where the Map tab would be (out on the street that spot becomes "Map", to step back), so the map has no buttons to `/views` or `/skyline-view`. The street panel links to Skyline View for the quiz, time slider and camera until those move into the panel | One map beats several separate modes | Jake, Dec 2026 |
| Buildings with no known date stay white, and lie flat in past years | Don't imply a date we don't have | #88, #89 |
| A free, read-only MCP server at /api/mcp serves the build-time snapshot to AI tools | Lets assistants look things up with sources and photo credits, at no cost and with no database load | Jake, Dec 30 2026 |

## Tried and removed
Don't bring these back unless Jake asks.
- `/top` (Top 100), `/random`, and the "buildings everyone knows" home section. (#60)
- Coloring OpenFreeMap buildings by guessing which shape matches. Our own tiles replaced it. (#82, #95)

**"Surprise me" is not on this list.** It was removed in #60 and came back as a map button in #88. Keep the button.

## On hold until Jake says go
- Ranking buildings by significance, and bulk-adding more of them.
- The agent pilot: stories, photos and announced projects.
- AI search and "ask the catalog".

## Open questions for Jake
Until these are answered, don't expand or remove the thing in question.
1. **Is `/explore` being retired?** Browse and the map cover most of it, but the footer still links to it.
2. **What should visitors mainly do:** wander the city with a phone, look something up, or collect? (`docs/IDEAS.md`)
3. **Are the short style hints in `src/lib/browse.ts` right?** They were flagged for an editor's check in #88.

## What you can decide yourself
**Proposed.** This is about choices inside the task you were given. It isn't permission to start unrequested work.

**Go ahead**
- Fix a bug at its cause, following existing patterns.
- Refactor code the task touches, if pages, URLs and data output stay the same.
- Add tests, correct docs, and fix accessibility or performance without changing the design.
- Choose names, file layout and small interaction details that match the current look.

**Propose first, in the PR or to Jake**
- A new route, main tab, map or dependency.
- Changing a URL, a filter's meaning, or how buildings are ordered or hidden.
- Removing or replacing something visitors can see.
- New wording about what the site is, or a new visual style.
- A new data source, or a new rule for matching records.

**Only with Jake's explicit OK**
- Merging, deleting files in R2 or data, or changing Neon `main`.
- Spending money, or changing accounts and secrets.
- Contacting anyone outside the project.

If you're unsure, pick the option that's easiest to undo, say what you chose in the PR, and carry on. Stop and ask only if it's in the last group or would waste a lot of work if wrong.

## Adding a decision
Add one line with the reason and the PR or "Jake". If it reverses an older one, edit the old entry. Remove **Proposed** once Jake confirms.
