import assert from "node:assert/strict";
import { test } from "node:test";
import { INITIAL_FIRST_INDEX, computeFirstIndex, mergeWhileReading } from "./scroll-anchor.ts";

test("prepend count subtracts from the first index", () => {
  assert.equal(computeFirstIndex(1_000_000, ["c", "d"], ["a", "b", "c", "d"]), 999_998);
});

test("full window replace resets the index", () => {
  assert.equal(computeFirstIndex(999_000, ["a", "b"], ["x", "y"]), INITIAL_FIRST_INDEX);
});

test("deleting the first row increases the index by 1", () => {
  assert.equal(computeFirstIndex(1_000_000, ["a", "b", "c"], ["b", "c"]), 1_000_001);
});

test("same head is idempotent", () => {
  assert.equal(computeFirstIndex(999_990, ["a", "b"], ["a", "b", "c"]), 999_990);
});

test("empty next window resets", () => {
  assert.equal(computeFirstIndex(5, ["a"], []), INITIAL_FIRST_INDEX);
});

test("reading-history merge keeps older rows, edits, drops, and appends once", () => {
  const older = { id: "old", timestamp: 1, text: "keep" };
  const a = { id: "a", timestamp: 10, text: "hello" };
  const b = { id: "b", timestamp: 20, text: "orig" };
  const c = { id: "c", timestamp: 30, text: "gone" };
  const prev = [older, a, b, c];
  const fresh = [
    { id: "a", timestamp: 10, text: "hello" },
    { id: "b", timestamp: 20, text: "edited" },
    { id: "d", timestamp: 40, text: "new" },
  ];
  const merged = mergeWhileReading(prev, fresh);
  assert.deepEqual(
    merged.map((m) => m.id),
    ["old", "a", "b", "d"],
  );
  assert.equal(merged[0], older);
  assert.equal(merged[1], a);
  assert.equal(merged.find((m) => m.id === "b")?.text, "edited");
  assert.equal(new Set(merged.map((m) => m.id)).size, merged.length);
});

test("unchanged reading merge returns the same array", () => {
  const prev = [
    { id: "old", timestamp: 1, text: "k" },
    { id: "a", timestamp: 10, text: "hello" },
  ];
  const fresh = [{ id: "a", timestamp: 10, text: "hello" }];
  assert.equal(mergeWhileReading(prev, fresh), prev);
});

test("optimistic rows inside the fresh window are kept", () => {
  const prev = [
    { id: "a", timestamp: 10, text: "hello" },
    { id: "opt-1", timestamp: 15, text: "sending" },
  ];
  const fresh = [{ id: "a", timestamp: 10, text: "hello" }];
  const merged = mergeWhileReading(prev, fresh);
  assert.equal(merged, prev);
});
