export { createX402Client } from './src/client/create-x402-client.js'
export { createAuthorizer } from './src/authorization/create-authorizer.js'
export { createMemorySpendStore } from './src/budget/create-memory-spend-store.js'
export { createRpcChainView } from './src/reconcile/rpc-chain-view.js'
export { ASSET_CATALOG } from './src/networks/asset-catalog.js'
export { PaymentError, PaymentErrorCode } from './src/errors.js'

// Types of the public contract, so an integrator can type what it passes to the client.
/** @typedef {import('./src/types.js').NetworkId} NetworkId */
/** @typedef {import('./src/types.js').AssetInfo} AssetInfo */
/** @typedef {import('./src/types.js').X402Account} X402Account */
/** @typedef {import('./src/types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('./src/types.js').TypedData} TypedData */
/** @typedef {import('./src/types.js').Rules} Rules */
/** @typedef {import('./src/types.js').BudgetConfig} BudgetConfig */
/** @typedef {import('./src/types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('./src/types.js').SpendStatus} SpendStatus */
/** @typedef {import('./src/types.js').Evidence} Evidence */
/** @typedef {import('./src/types.js').SpendEntry} SpendEntry */
/** @typedef {import('./src/types.js').SpendKey} SpendKey */
/** @typedef {import('./src/types.js').ReserveLimits} ReserveLimits */
/** @typedef {import('./src/types.js').ReserveResult} ReserveResult */
/** @typedef {import('./src/types.js').SpendStore} SpendStore */
/** @typedef {import('./src/types.js').PaymentEvent} PaymentEvent */
/** @typedef {import('./src/types.js').PaymentResult} PaymentResult */
/** @typedef {import('./src/types.js').ChainView} ChainView */
/** @typedef {import('./src/client/create-x402-client.js').X402ClientConfig} X402ClientConfig */
/** @typedef {import('./src/client/create-x402-client.js').X402Client} X402Client */
/** @typedef {import('./src/errors.js').PaymentErrorCodeName} PaymentErrorCodeName */
