// Owner: Dev 2 (B4). Consumed by: client, reconcile (Dev 2).

/** @typedef {import('../types.js').PaymentEvent} PaymentEvent */

/**
 * Calls the app callback after the state is persisted. A failing callback never changes the payment.
 * Events must not carry the signed authorization, keys or URLs with sensitive query params.
 * @param {((event: PaymentEvent) => void | Promise<void>) | undefined} handler
 * @param {PaymentEvent} event
 * @returns {Promise<void>}
 */
export async function emitPaymentEvent (handler, event) {
  // TODO(B4): swallow and report handler errors without rethrowing.
  throw new Error('Not implemented')
}
