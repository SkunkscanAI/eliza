// How a Bitcoin check reads transactions, in words. The two limits match the
// backend's (packages/agent/src/skunkscan/limits.ts).
export const LIST_LIMIT = 1000;
export const DETAIL_LIMIT = 100;

export function transactionsSentence(listed: number, listLimit: number = LIST_LIMIT): string {
  if (listed === 0) return "We found no transactions to list.";
  if (listed === 1) return "We listed your 1 transaction and read it in detail.";
  const count = listed.toLocaleString("en-US");
  const which = listed >= listLimit ? `your latest ${count}` : `your ${count}`;
  return listed <= DETAIL_LIMIT
    ? `We listed ${which} transactions and read all of them in detail.`
    : `We listed ${which} transactions and read the newest ${DETAIL_LIMIT} in detail.`;
}
