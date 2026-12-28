// Intersect the horizontal ray with each polygon using even/odd crossings.
// Project the solid intervals back to the target so elevated floors leave gaps.
export function visibility([x, y], [tx, ty], height, shapes, base = 0) {
  const eye = 1.65;
  const blocked = new Set();
  for (const { rings, h, mh = 0 } of shapes) {
    const cuts = [];
    for (const ring of rings) {
      let previous;
      for (const [a, b] of ring) {
        const side = (a - x) * (ty - y) - (b - y) * (tx - x);
        const along = Math.abs(tx - x) > Math.abs(ty - y) ? (a - x) / (tx - x) : (b - y) / (ty - y);
        if (previous && side > 0 !== previous.side > 0) {
          cuts.push(along + ((previous.along - along) * side) / (side - previous.side));
        }
        previous = { side, along };
      }
    }
    cuts.sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i += 2) {
      const near = Math.max(0, cuts[i - 1]),
        far = Math.min(1, cuts[i]);
      if (near >= far) continue;
      for (let j = 0; j < 100; j++) {
        const rise = base + ((height - base) * (j + 0.5)) / 100 - eye;
        const start = eye + near * rise,
          end = eye + far * rise;
        if (Math.max(start, end) >= mh && Math.min(start, end) <= h) blocked.add(j);
      }
    }
  }
  return { visible: 100 - blocked.size, upper: 25 - [...blocked].filter((i) => i >= 75).length };
}
