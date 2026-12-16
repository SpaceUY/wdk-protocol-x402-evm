// Owner: Dev 2 (B4, B5). Shared by the client and reconcile: one mapping from a stored attempt to a PaymentResult.

import { PaymentError } from '../errors.js'

/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */

/**
 * The stored state of an attempt as a result. With a target, the origin and path come from its URL
 * (the fingerprint already matched it). Without one, the stored attempt has no origin or path, so `payment` omits them.
 * @param {SpendEntry} entry
 * @param {URL} [target]
 * @returns {PaymentResult}
 */
export function resultOf (entry, target) {
  const { paymentId, evidence } = entry
  if (entry.status === 'settled') {
    const payment = {
      paymentId,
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
    return { status: 'settled', paymentId, payment, txHash: evidence?.txHash }
  }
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
