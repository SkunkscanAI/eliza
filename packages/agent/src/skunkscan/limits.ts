// How many of an address's most recent transactions a Bitcoin check lists.
// Shared by the check itself (wallet.ts) and the free result box, which says
// how many were looked at.
export const BITCOIN_TRANSACTION_LIST_LIMIT = 1000;
// Of those, how many of the newest are read in full (plus the oldest one).
export const BITCOIN_TRANSACTION_DETAIL_LIMIT = 100;
