import test from "node:test";
import assert from "node:assert/strict";
import { visibility } from "./lib/visibility.mjs";

function wall(x, h, mh = 0) {
  return {
    h,
    mh,
    rings: [
      [
        [x, -1],
        [x + 1, -1],
        [x + 1, 1],
        [x, 1],
        [x, -1],
      ],
    ],
  };
}
const score = (...walls) => visibility([0, 0], [10, 0], 100, walls);
test("projects the nearest roof edge, ignoring shapes behind either end", () => {
  assert.deepEqual(score(wall(-3, 100), wall(11, 100), wall(5, 26)), { visible: 50, upper: 25 });
});
test("elevated blockers leave a gap below and overlapping walls count once", () => {
  assert.deepEqual(score(wall(5, 100, 31), wall(5, 100, 31)), { visible: 51, upper: 0 });
});
test("a clear deck can sit entirely above a low blocker", () => {
  assert.equal(visibility([0, 0], [10, 0], 44, [wall(5, 20)], 41).visible, 100);
  assert.equal(visibility([0, 0], [10, 0], 44, [wall(5, 30)], 41).visible, 0);
});
