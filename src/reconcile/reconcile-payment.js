// Owner: Dev 2 (B5). Consumed by: client (Dev 2).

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
export async function reconcilePayment (args) {
  // TODO(B5): by txHash, else by network + contract + payer + nonce. confirm | release | keep pending.
  throw new Error('Not implemented')
}
