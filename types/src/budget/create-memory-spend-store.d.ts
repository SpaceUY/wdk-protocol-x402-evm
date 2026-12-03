/** @typedef {import('../types.js').SpendStore} SpendStore */
/**
 * In-memory SpendStore for tests. Same guarantees as the real ones: atomic, idempotent transitions.
 * @returns {SpendStore}
 */
export function createMemorySpendStore(): SpendStore;
export type SpendStore = import("../types.js").SpendStore;
