import type { NumberedSource } from "@/lib/building-reference";

export function SourceRefs({ nums }: { nums: number[] }) {
  if (!nums.length) return null;
  return (
    <sup className="ref-source-refs" aria-label="Sources">
      {nums.map((num) => (
        <a key={num} href={`#source-${num}`}>[{num}]</a>
      ))}
    </sup>
  );
}

export function NumberedSourceList({ sources }: { sources: NumberedSource[] }) {
  if (!sources.length) return <p className="ref-paragraph">No published sources yet.</p>;
  return (
    <ol className="ref-source-list">
      {sources.map((source) => (
        <li key={source.href} id={`source-${source.num}`}>
          <div>
            <span className="ref-source-num">{source.num}.</span>
            <a href={source.href}>{source.label}</a>
          </div>
          {source.owner && <span>{source.owner}</span>}
          {source.locators.length > 0 && <span>{source.locators.join(" · ")}</span>}
        </li>
      ))}
    </ol>
  );
}