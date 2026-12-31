// The wording about how many transactions a check read. Run: bun test ./tests
import { expect, test } from "bun:test";
import { transactionsSentence } from "../src/lib/transactionCounts";

test("says how many were listed and how many were read in detail", () => {
  expect(transactionsSentence(1000, 1000)).toBe(
    "We listed your latest 1,000 transactions and read the newest 100 in detail.",
  );
  expect(transactionsSentence(250, 1000)).toBe(
    "We listed your 250 transactions and read the newest 100 in detail.",
  );
  expect(transactionsSentence(100, 1000)).toBe(
    "We listed your 100 transactions and read all of them in detail.",
  );
  expect(transactionsSentence(1, 1000)).toBe(
    "We listed your 1 transaction and read it in detail.",
  );
  expect(transactionsSentence(0)).toBe("We found no transactions to list.");
});
