/** @typedef {import('../types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../types.js').SpendKey} SpendKey */
/** @typedef {import('../types.js').SpendStore} SpendStore */
/**
 * The payment fields of an intent as the store keeps them: the store calls the token contract `contract`.
 * @param {PaymentIntent} intent
 */
export function entryOf(intent: PaymentIntent): {
    network: string;
    assetId: string;
    contract: string;
    amount: bigint;
    payer: string;
    payTo: string;
    validAfter: number;
    validBefore: number;
    nonce: string;
};
/**
 * The stored state of an attempt as a result.
 * @param {SpendEntry} entry
 * @param {URL} [target]
 * @returns {PaymentResult}
 */
export function resultOf(entry: SpendEntry, target?: URL): PaymentResult;
/**
 * Saves why an attempt is still pending. The reason is informative: failing to save it never changes the payment.
 * @param {SpendStore} store
 * @param {SpendKey} key
 * @param {string} reason
 */
export function notePendingQuietly(store: SpendStore, key: SpendKey, reason: string): Promise<void>;
export type PaymentIntent = import("../types.js").PaymentIntent;
export type PaymentResult = import("../types.js").PaymentResult;
export type SpendEntry = import("../types.js").SpendEntry;
export type SpendKey = import("../types.js").SpendKey;
export type SpendStore = import("../types.js").SpendStore;
