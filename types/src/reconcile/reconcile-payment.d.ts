/** @typedef {import('../types.js').SpendKey} SpendKey */
/** @typedef {import('../types.js').SpendStore} SpendStore */
/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').PaymentEvent} PaymentEvent */
/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/**
 * Settles or releases a stored attempt using chain evidence. Without enough evidence it stays pending.
 * A timeout, an RPC error or the local clock alone never release a reservation.
 * @param {{ key: SpendKey, store: SpendStore, chain: ChainView, emit: (event: PaymentEvent) => Promise<void> }} args
 * @returns {Promise<PaymentResult>}
 */
export function reconcilePayment(args: {
    key: SpendKey;
    store: SpendStore;
    chain: ChainView;
    emit: (event: PaymentEvent) => Promise<void>;
}): Promise<PaymentResult>;
export type SpendKey = import("../types.js").SpendKey;
export type SpendStore = import("../types.js").SpendStore;
export type ChainView = import("../types.js").ChainView;
export type PaymentEvent = import("../types.js").PaymentEvent;
export type PaymentResult = import("../types.js").PaymentResult;
