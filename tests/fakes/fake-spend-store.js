// Fake SpendStore: entries live in a Map. Each transition runs in one synchronous step, so it is atomic.
// The A2 store replaces this one. `calls` counts the transitions so a test can prove one did not happen.

const keyOf = ({ payer, network, asset }) => [payer, network, asset].map((part) => part.toLowerCase()).join('|')
const entryKey = ({ budgetId, paymentId }) => `${budgetId}|${paymentId}`

/**
 * @param {Array<{ payer: string, network: string, asset: string, amount: bigint }>} [reservations] Open reservations.
 */
export function createFakeSpendStore (reservations = []) {
  const entries = new Map()
  const calls = { reservePending: 0, confirm: 0, release: 0 }

  const transition = (key, status, evidence) => {
    const entry = entries.get(entryKey(key))
    if (!entry) throw new Error('No such entry')
    if (entry.status !== 'pending') return entry
    const next = { ...entry, status, evidence }
    entries.set(entryKey(key), next)
    return next
  }

  return {
    entries,
    calls,
    get: async (key) => entries.get(entryKey(key)) ?? null,
    getReserved: async (query) => [
      ...reservations,
      ...[...entries.values()].filter((entry) => entry.status === 'pending').map((entry) => ({ ...entry, asset: entry.contract }))
    ]
      .filter((reservation) => keyOf(reservation) === keyOf(query))
      .reduce((total, reservation) => total + reservation.amount, 0n),
    reservePending: async (entry) => {
      calls.reservePending++
      const known = entries.get(entryKey(entry))
      if (known) return { outcome: known.fingerprint === entry.fingerprint ? 'existing' : 'conflict', entry: known }
      const created = { ...entry, status: 'pending' }
      entries.set(entryKey(entry), created)
      return { outcome: 'won', entry: created }
    },
    confirm: async (key, evidence) => {
      calls.confirm++
      return transition(key, 'settled', evidence)
    },
    release: async (key, evidence) => {
      calls.release++
      return transition(key, evidence.kind === 'rejected_before_signing' ? 'rejected' : 'released', evidence)
    },
    notePending: async (key, reason) => {
      const entry = entries.get(entryKey(key))
      if (!entry) throw new Error('No such entry')
      if (entry.status !== 'pending') return entry
      const next = { ...entry, reason }
      entries.set(entryKey(key), next)
      return next
    },
    verifySettlement: async (key, evidence) => {
      const entry = entries.get(entryKey(key))
      if (!entry) throw new Error('No such entry')
      if (entry.status !== 'settled' || entry.evidence?.source === 'chain') return entry
      const next = { ...entry, evidence }
      entries.set(entryKey(key), next)
      return next
    }
  }
}
