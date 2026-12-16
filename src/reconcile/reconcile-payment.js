// Owner: Dev 2 (B5). Consumed by: client (Dev 2).

import { resultOf } from '../client/payment-result.js'

/** @typedef {import('../types.js').SpendKey} SpendKey */
/** @typedef {import('../types.js').SpendStore} SpendStore */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').Evidence} Evidence */
/** @typedef {import('../types.js').PaymentEvent} PaymentEvent */
/** @typedef {import('../types.js').PaymentResult} PaymentResult */

/** `detail` of the release evidence when the payer canceled the authorization on-chain. */
const CANCELED_BY_PAYER = 'canceled_by_payer'

/**
 * What the chain says about an entry, found by its nonce. Only the error name of a failed read is kept: its message can carry the RPC URL.
 * @param {SpendEntry} entry
 * @param {ChainView} chain
 * @returns {Promise<{ outcome: 'settled', txHash?: string } | { outcome: 'expired', evidence: Evidence } | { outcome: 'pending', reason: string }>}
 */
async function readChain (entry, chain) {
  const { network, contract, payer, payTo, amount, nonce, validBefore } = entry
  const authorization = { network, contract, payer, nonce }
  const expired = async () => (await chain.getConfirmedTimestamp(network)) > validBefore
  try {
    let used = await chain.isAuthorizationUsed(authorization)
    if (!used) {
      if (!(await expired())) return { outcome: 'pending', reason: 'The authorization has not expired at the confirmed block yet' }
      // The nonce is read again after the clock: a transfer in between would otherwise be released as unused.
      used = await chain.isAuthorizationUsed(authorization)
      if (!used) return { outcome: 'expired', evidence: { kind: 'expired_unsettled' } }
    }

    // Not the seller's txHash: it could point to another transfer with the same payer, recipient and amount.
    const transfer = await chain.findTransfer({ network, contract, payer, payTo, amount, nonce })
    if (transfer.canceled) {
      // A canceled nonce can never transfer; it is released once expired, so the evidence stays true.
      if (!(await expired())) return { outcome: 'pending', reason: 'The authorization was canceled by the payer and has not expired at the confirmed block yet' }
      return { outcome: 'expired', evidence: { kind: 'expired_unsettled', txHash: transfer.txHash, detail: CANCELED_BY_PAYER } }
    }
    if (!transfer.matches) return { outcome: 'pending', reason: 'The authorization is used but no matching transfer was found' }
    return { outcome: 'settled', txHash: transfer.txHash }
  } catch (error) {
    return { outcome: 'pending', reason: `The chain could not be read (${error?.name ?? 'Error'})` }
  }
}

/**
 * A settlement the chain does not confirm keeps its state: the money may have moved, so it is never released.
 * @param {SpendKey} key
 * @param {SpendEntry} entry
 * @param {SpendStore} store
 * @param {ChainView} chain
 * @returns {Promise<PaymentResult>}
 */
async function verify (key, entry, store, chain) {
  const seen = await readChain(entry, chain)
  if (seen.outcome !== 'settled') return resultOf(entry)
  try {
    return resultOf(await store.verifySettlement(key, { kind: 'settlement', txHash: seen.txHash, source: 'chain' }))
  } catch {
    // A store from before verifySettlement, or a failed write: the payment is still settled, only unverified.
    return resultOf(entry)
  }
}

/**
 * Settles or releases a stored attempt using chain evidence, and verifies a settlement from the seller. Without enough evidence it stays pending.
 * A timeout, an RPC error or the local clock alone never release a reservation.
 * @param {{ key: SpendKey, store: SpendStore, chain: ChainView, emit: (event: PaymentEvent) => Promise<void> }} args
 * @returns {Promise<PaymentResult>}
 */
export async function reconcilePayment ({ key, store, chain, emit }) {
  const entry = await store.get(key)
  if (!entry) throw new Error('Unknown payment')
  if (entry.status === 'settled' && entry.evidence?.source !== 'chain') return verify(key, entry, store, chain)
  if (entry.status !== 'pending') return resultOf(entry)

  const { paymentId, network, assetId, amount } = entry
  const seen = await readChain(entry, chain)

  if (seen.outcome === 'settled') {
    const closed = await store.confirm(key, { kind: 'settlement', txHash: seen.txHash, source: 'chain' })
    await emit({ type: 'settled', paymentId, network, assetId, amount, txHash: seen.txHash })
    return resultOf(closed)
  }
  if (seen.outcome === 'expired') {
    const closed = await store.release(key, seen.evidence)
    await emit({ type: 'released', paymentId, network, assetId, amount })
    return resultOf(closed)
  }
  try {
    await store.notePending(key, seen.reason)
  } catch {
    // The reason is informative: failing to save it never changes the payment.
  }
  return { status: 'pending', paymentId, reason: seen.reason }
}
