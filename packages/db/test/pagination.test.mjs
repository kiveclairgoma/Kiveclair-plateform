import test from "node:test";
import assert from "node:assert/strict";
import { clampPageSize, parseCursor, toCursorPage } from "../src/pagination.ts";

test("clampPageSize borne les listes publiques et admin", () => {
  assert.equal(clampPageSize(undefined, 24, 50), 24);
  assert.equal(clampPageSize("0", 24, 50), 1);
  assert.equal(clampPageSize("500", 24, 50), 50);
  assert.equal(clampPageSize("invalide", 24, 50), 24);
});

test("parseCursor refuse les curseurs non entiers ou non positifs", () => {
  assert.equal(parseCursor("42"), 42);
  assert.equal(parseCursor("0"), undefined);
  assert.equal(parseCursor("4.2"), undefined);
  assert.equal(parseCursor("abc"), undefined);
});

test("toCursorPage retire la ligne sentinelle et expose le prochain curseur", () => {
  assert.deepEqual(toCursorPage([{ id: 9 }, { id: 8 }, { id: 7 }], 2), {
    rows: [{ id: 9 }, { id: 8 }],
    nextCursor: 8,
  });
  assert.deepEqual(toCursorPage([{ id: 9 }], 2), {
    rows: [{ id: 9 }],
    nextCursor: undefined,
  });
});
