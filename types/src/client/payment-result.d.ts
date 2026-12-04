/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/**
 * The stored state of an attempt as a result. With a target, the origin and path come from its URL
 * (the fingerprint already matched it). Without one, the stored attempt has no origin or path, so `payment` omits them.
 * @param {SpendEntry} entry
 * @param {URL} [target]
 * @returns {PaymentResult}
 */
export function resultOf(entry: SpendEntry, target?: URL): PaymentResult;
export type PaymentResult = import("../types.js").PaymentResult;
export type SpendEntry = import("../types.js").SpendEntry;
