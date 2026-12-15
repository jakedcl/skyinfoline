import Image from "next/image";
import Link from "next/link";
import type { NearbyRow } from "@/lib/building-reference";
import { buildingPath } from "@/lib/presentation";

type Props = {
  rows: NearbyRow[];
  sparse: boolean;
  mapped: boolean;
};

export function NearbyTable({ rows, sparse, mapped }: Props) {
  if (!mapped) {
    return <p className="ref-paragraph">Not mapped — nearest buildings are listed once this site has map coordinates.</p>;
  }
  if (!rows.length) {
    return <p className="ref-paragraph">No other mapped buildings within the nearest-eight radius.</p>;
  }

  return (
    <table className="ref-nearby-table">
      <thead>
        <tr>
          <th scope="col" className="ref-nearby-col-photo"><span className="sr-only">Photo</span></th>
          <th scope="col">Building</th>
          {sparse && <th scope="col">Year</th>}
          {sparse && <th scope="col">Style</th>}
          <th scope="col">Distance</th>
          <th scope="col">Walk</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <td>
              <span className="ref-nearby-thumb">
                {row.photoPath ? (
                  <Image
                    src={row.photoPath}
                    alt=""
                    width={56}
                    height={42}
                    sizes="3.5rem"
                    unoptimized
                  />
                ) : (
                  <span className="ref-peer-thumb-empty" aria-hidden="true" />
                )}
              </span>
            </td>
            <td><Link href={buildingPath(row.id)}>{row.name}</Link></td>
            {sparse && <td>{row.year ?? "—"}</td>}
            {sparse && <td>{row.styleLabel ?? "—"}</td>}
            <td className="ref-nearby-num">{Math.round(row.meters).toLocaleString("en-US")} m</td>
            <td className="ref-nearby-num">{row.walkMinutes} min</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}