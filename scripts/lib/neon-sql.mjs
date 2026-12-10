// Tiny Neon client shared by the db scripts. It uses Neon's SQL-over-HTTPS endpoint, so it needs no
// Postgres driver and works where port 5432 is blocked. The connection string comes from the
// environment only (NEON_DATABASE_URL) and is never printed.

export function connect(url = process.env.NEON_DATABASE_URL) {
  if (!url) {
    console.error("Set NEON_DATABASE_URL (a Neon connection string). Never commit it.");
    process.exit(1);
  }
  const host = new URL(url.replace(/^postgres(ql)?:/, "https:")).host;
  const headers = { "Neon-Connection-String": url, "Content-Type": "application/json" };

  async function post(body, label) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await fetch(`https://${host}/sql`, { method: "POST", headers, body: JSON.stringify(body) });
      if (res.ok) return res.json();
      const text = await res.text();
      if (res.status >= 500 || res.status === 429) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw new Error(`SQL failed (${res.status}): ${redact(text).slice(0, 700)}\n${label.slice(0, 200)}`);
    }
    throw new Error("SQL failed after retries");
  }

  // One statement, one connection.
  const sql = (query, params = []) => post({ query, params }, query);

  // Several statements in ONE transaction on ONE connection (so `set local` sticks, and it all
  // succeeds or none of it does).
  const batch = (statements) =>
    post({ queries: statements.map((query) => ({ query, params: [] })) }, statements[0] ?? "");

  return { sql, batch };
}

const redact = (s) => s.replace(/npg_[A-Za-z0-9]+/g, "***");

// Splits a SQL file into statements. Understands -- comments, 'quotes', "identifiers" and $$ bodies.
export function splitSql(text) {
  const out = [];
  let cur = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const two = text.slice(i, i + 2);
    if (two === "--") {
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    if (c === "'" || c === '"') {
      const q = c;
      cur += c;
      i++;
      while (i < text.length) {
        cur += text[i];
        if (text[i] === q) {
          if (text[i + 1] === q) { cur += text[i + 1]; i += 2; continue; }
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (c === "$") {
      const m = /^\$[A-Za-z_]*\$/.exec(text.slice(i));
      if (m) {
        const end = text.indexOf(m[0], i + m[0].length);
        if (end === -1) throw new Error("Unterminated $$ block");
        cur += text.slice(i, end + m[0].length);
        i = end + m[0].length;
        continue;
      }
    }
    if (c === ";") {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
      i++;
      continue;
    }
    cur += c;
    i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
