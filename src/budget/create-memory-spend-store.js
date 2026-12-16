// Owner: Dev 1 (A2). Consumed by: client (Dev 2).

/** @typedef {import('../types.js').SpendStore} SpendStore */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../types.js').SpendKey} SpendKey */

/** Final status reached by `release`, by the kind of evidence. */
const FINAL_BY_EVIDENCE = new Map([
  ['rejected_before_signing', 'rejected'],
  ['expired_unsettled', 'released']
])

/** @param {SpendKey} key */
const idOf = ({ budgetId, paymentId }) => JSON.stringify([budgetId, paymentId])
/** @param {string} address */
const lower = (address) => address.toLowerCase()
/** @param {SpendEntry[]} list */
const sumAmounts = (list) => list.reduce((total, entry) => total + entry.amount, 0n)
/** @param {any} value */
const copy = (value) => structuredClone(value)

/**
 * In-memory SpendStore for tests. Same guarantees as the real ones: atomic, idempotent transitions.
 * Atomic because no method awaits between reading and writing the Map.
 * @returns {SpendStore}
 */
export function createMemorySpendStore () {
  /** @type {Map<string, SpendEntry>} */
  const entries = new Map()

  /** @param {SpendKey} key */
  const find = (key) => {
    const entry = entries.get(idOf(key))
    if (!entry) throw new Error(`Unknown spend entry: ${key.budgetId}/${key.paymentId}`)
    return entry
  }

  /** Open reservations of one payer, on one network, for one token, from any day. */
  const reservedFor = ({ payer, network, asset }) => sumAmounts([...entries.values()].filter((entry) =>
    entry.status === 'pending' &&
    entry.network === network &&
    lower(entry.payer) === lower(payer) &&
    lower(entry.contract) === lower(asset)
  ))

  /** Settled plus open amount of the same budget, logical asset and UTC day, on every network. */
  const spentOnDay = ({ budgetId, assetId, utcDay }) => sumAmounts([...entries.values()].filter((entry) =>
    (entry.status === 'pending' || entry.status === 'settled') &&
    entry.budgetId === budgetId &&
    entry.assetId === assetId &&
    entry.utcDay === utcDay
  ))

  return {
    async get (key) {
      const entry = entries.get(idOf(key))
      return entry ? copy(entry) : null
    },

    async getReserved (query) {
      return reservedFor(query)
    },

    /**
     * `existing` also answers for a closed (rejected or released) attempt, and the fingerprint
     * does not cover the amount: callers must check the returned entry before signing.
     */
    async reservePending (input, limits) {
      if (typeof input.amount !== 'bigint' || input.amount <= 0n) {
        throw new Error('amount must be a positive bigint')
      }
      const existing = entries.get(idOf(input))
      if (existing) {
        const outcome = existing.fingerprint === input.fingerprint ? 'existing' : 'conflict'
        return { outcome, entry: copy(existing) }
      }

      const reserved = reservedFor({ payer: input.payer, network: input.network, asset: input.contract })
      if (limits.observedBalance - reserved < input.amount) {
        return { outcome: 'limit_exceeded', code: 'NO_FUNDED_NETWORK' }
      }
      if (spentOnDay(input) + input.amount > limits.dailyLimit) {
        return { outcome: 'limit_exceeded', code: 'DAILY_BUDGET_EXCEEDED' }
      }

      const entry = { ...input, status: 'pending' }
      const result = { outcome: 'won', entry: copy(entry) } // copy first: if it throws, nothing was stored
      entries.set(idOf(entry), entry)
      return result
    },

    async confirm (key, evidence) {
      if (evidence.kind !== 'settlement') {
        throw new Error(`confirm needs settlement evidence, got ${evidence.kind}`)
      }
      const entry = find(key)
      if (entry.status === 'pending') {
        const proof = copy(evidence) // copy first: if it throws, the entry stays pending
        entry.status = 'settled'
        entry.evidence = proof
      } else if (entry.status !== 'settled') {
        throw new Error(`Cannot confirm an entry that is ${entry.status}`)
      }
      return copy(entry)
    },

    async release (key, evidence) {
      const target = FINAL_BY_EVIDENCE.get(evidence.kind)
      if (!target) {
        throw new Error(`release needs rejected_before_signing or expired_unsettled evidence, got ${evidence.kind}`)
      }
      const entry = find(key)
      if (entry.status === 'pending') {
        const proof = copy(evidence) // copy first: if it throws, the entry stays pending
        entry.status = target
        entry.evidence = proof
      } else if (entry.status !== target) {
        throw new Error(`Cannot release an entry that is ${entry.status}`)
      }
      return copy(entry)
    },

    // A closed entry is returned as it is: the note can lose a race with confirm or release.
    async notePending (key, reason) {
      const entry = find(key)
      if (entry.status === 'pending') entry.reason = reason
      return copy(entry)
    },

    async verifySettlement (key, evidence) {
      if (evidence.kind !== 'settlement' || evidence.source !== 'chain') {
        throw new Error('verifySettlement needs settlement evidence from the chain')
      }
      const entry = find(key)
      if (entry.status === 'settled' && entry.evidence?.source !== 'chain') entry.evidence = copy(evidence)
      return copy(entry)
    }
  }
}
