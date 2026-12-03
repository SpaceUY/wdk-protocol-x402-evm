// Owner: Dev 1 (A2). Consumed by: client (Dev 2).

/** @typedef {import('../types.js').SpendStore} SpendStore */

/**
 * In-memory SpendStore for tests. Same guarantees as the real ones: atomic, idempotent transitions.
 * @returns {SpendStore}
 */
export function createMemorySpendStore () {
  // TODO(A2): implement get, getReserved, reservePending, confirm and release.
  throw new Error('Not implemented')
}
