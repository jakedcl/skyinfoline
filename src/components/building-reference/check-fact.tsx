import type { CheckFact } from "@/lib/building-reference";

export function CheckFactBox({ fact }: { fact: CheckFact }) {
  return (
    <aside className="ref-check-fact">
      <strong>Check this fact</strong>
      <p>{fact.note}</p>
      {fact.href && (
        <p>
          <a href={fact.href}>{fact.label ?? "Source note"}</a>
        </p>
      )}
    </aside>
  );
}