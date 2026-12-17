// The stored attempt in one place: an intent as a SpendEntry and back. Shared by the authorizer, the client and reconcile.

import { PaymentError } from '../errors.js'

/** @typedef {import('../types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../types.js').SpendKey} SpendKey */
/** @typedef {import('../types.js').SpendStore} SpendStore */

/**
 * The payment fields of an intent as the store keeps them: the store calls the token contract `contract`.
 * @param {PaymentIntent} intent
 */
export function entryOf (intent) {
  const { network, assetId, asset, amount, payer, payTo, validAfter, validBefore, nonce } = intent
  return { network, assetId, contract: asset, amount, payer, payTo, validAfter, validBefore, nonce }
}

/**
 * The inverse of entryOf. With a target, the origin and path come from its URL (the fingerprint already matched it).
 * Without one, the stored attempt has no origin or path, so they are omitted.
 * @param {SpendEntry} entry
 * @param {URL} [target]
 */
function paymentOf (entry, target) {
  return {
    paymentId: entry.paymentId,
    method: /** @type {'GET'} */ ('GET'),
    ...(target && { origin: target.origin, path: target.pathname }),
    x402Version: /** @type {2} */ (2),
    scheme: /** @type {'exact'} */ ('exact'),
    network: entry.network,
    asset: entry.contract,
    assetId: entry.assetId,
    payer: entry.payer,
    payTo: entry.payTo,
    amount: entry.amount,
    validAfter: entry.validAfter,
    validBefore: entry.validBefore,
    nonce: entry.nonce
  }
}

/**
 * The stored state of an attempt as a result.
 * @param {SpendEntry} entry
 * @param {URL} [target]
 * @returns {PaymentResult}
 */
export function resultOf (entry, target) {
  const { paymentId, evidence } = entry
  if (entry.status === 'settled') return { status: 'settled', paymentId, payment: paymentOf(entry, target), txHash: evidence?.txHash }
  if (entry.status === 'rejected') {
    const code = /** @type {import('../errors.js').PaymentErrorCodeName} */ (evidence?.code ?? 'POLICY_DENIED')
    return { status: 'rejected', paymentId, error: new PaymentError(code, evidence?.detail ?? 'The payment was rejected') }
  }
  if (entry.status === 'released') {
    const closedWith = /** @type {import('../types.js').Evidence} */ (evidence)
    return { status: 'released', paymentId, evidence: closedWith }
  }
  return { status: 'pending', paymentId, reason: entry.reason ?? 'The payment is still pending; reconcile it before paying again' }
}

/**
 * Saves why an attempt is still pending. The reason is informative: failing to save it never changes the payment.
 * @param {SpendStore} store
 * @param {SpendKey} key
 * @param {string} reason
 */
export async function notePendingQuietly (store, key, reason) {
  try {
    await store.notePending(key, reason)
  } catch {}
}
