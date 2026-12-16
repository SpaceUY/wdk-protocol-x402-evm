/**
 * Settles or releases a stored attempt using chain evidence, and verifies a settlement from the seller. Without enough evidence it stays pending.
 * A timeout, an RPC error or the local clock alone never release a reservation.
 * @param {{ key: SpendKey, store: SpendStore, chain: ChainView, emit: (event: PaymentEvent) => Promise<void> }} args
 * @returns {Promise<PaymentResult>}
 */
export function reconcilePayment({ key, store, chain, emit }: {
    key: SpendKey;
    store: SpendStore;
    chain: ChainView;
    emit: (event: PaymentEvent) => Promise<void>;
}): Promise<PaymentResult>;
export type SpendKey = import("../types.js").SpendKey;
export type SpendStore = import("../types.js").SpendStore;
export type SpendEntry = import("../types.js").SpendEntry;
export type ChainView = import("../types.js").ChainView;
export type Evidence = import("../types.js").Evidence;
export type PaymentEvent = import("../types.js").PaymentEvent;
export type PaymentResult = import("../types.js").PaymentResult;
