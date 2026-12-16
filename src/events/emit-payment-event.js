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
  if (!handler) return
  // Copy only the typedef fields: whatever else the caller holds (signature, URL) never reaches the app.
  const { type, paymentId, network, assetId, amount, code, txHash, reason } = event
  const fields = Object.entries({ type, paymentId, network, assetId, amount, code, txHash, reason }).filter(([, value]) => value !== undefined)
  const safe = /** @type {PaymentEvent} */ (Object.fromEntries(fields))
  try {
    await handler(safe)
  } catch {
    // The app callback is not part of the payment: its failure must not change it, and there is no safe place to log it.
  }
}
