"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { BrowseLink } from "@/lib/browse";
import { normalize } from "@/lib/search-text";

/** Every remaining name, with a box to narrow it down. */
export function NameList({ title, placeholder, links }: { title: string; placeholder: string; links: BrowseLink[] }) {
  const [query, setQuery] = useState("");
  const wanted = normalize(query);
  const matches = useMemo(
    () => (wanted ? links.filter((link) => normalize(link.name).includes(wanted)) : links),
    [links, wanted],
  );
  return (
    <section className="br-rest" aria-labelledby="more-names">
      <h2 id="more-names">{title}</h2>
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" />
      <p className="sr-only" role="status">{wanted ? `${matches.length} found` : ""}</p>
      {matches.length > 0 ? (
        <ul className="br-names">
          {matches.map((link) => (
            <li key={link.href}><Link href={link.href} prefetch={false}>{link.name}<small>{link.count.toLocaleString("en-US")}</small></Link></li>
          ))}
        </ul>
      ) : <p className="br-lead">Nothing by that name.</p>}
    </section>
  );
}
