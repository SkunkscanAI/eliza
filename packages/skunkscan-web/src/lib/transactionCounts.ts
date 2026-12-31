// How a Bitcoin check reads transactions, in words. The two limits match the
// backend's (packages/agent/src/skunkscan/limits.ts).
export const LIST_LIMIT = 1000;
export const DETAIL_LIMIT = 100;

// "someUnread": some transactions could not be read in detail. The sentence
// then claims nothing about reading; the backend's note says what was missed.
export function transactionsSentence(
  listed: number,
  listLimit: number = LIST_LIMIT,
  someUnread = false,
): string {
  if (listed === 0) return "We found no transactions to list.";
  const count = listed.toLocaleString("en-US");
  const which = listed >= listLimit ? `the latest ${count}` : count;
  const noun = listed === 1 ? "transaction" : "transactions";
  if (someUnread) return `We listed ${which} ${noun}.`;
  if (listed === 1) return "We listed 1 transaction and read it in detail.";
  return listed <= DETAIL_LIMIT
    ? `We listed ${which} transactions and read all of them in detail.`
    : `We listed ${which} transactions and read the newest ${DETAIL_LIMIT} in detail.`;
}
