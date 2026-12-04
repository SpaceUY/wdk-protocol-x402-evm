/**
 * In-memory SpendStore for tests. Same guarantees as the real ones: atomic, idempotent transitions.
 * Atomic because no method awaits between reading and writing the Map.
 * @returns {SpendStore}
 */
export function createMemorySpendStore(): SpendStore;
export type SpendStore = import("../types.js").SpendStore;
export type SpendEntry = import("../types.js").SpendEntry;
export type SpendKey = import("../types.js").SpendKey;
