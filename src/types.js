// Shared contract types. JSDoc only: tsc turns these into types/*.d.ts.
// Changing a shape here affects both devs, so agree on it first.

/**
 * Network id in CAIP-2 format, e.g. 'eip155:84532' (Base Sepolia).
 * @typedef {string} NetworkId
 */

/**
 * One supported token on one network. The catalog is a plain array of these.
 * @typedef {Object} AssetInfo
 * @property {NetworkId} network
 * @property {string} contract Token contract address.
 * @property {string} logicalAsset Same value across networks for the same money, e.g. 'USDC'.
 * @property {number} decimals
 * @property {{ name: string, version: string }} eip712Domain Domain the token expects in EIP-3009.
 */

/**
 * Minimal WDK account the module needs. The app owns the wallet and its keys.
 * @typedef {Object} X402Account
 * @property {() => Promise<string>} getAddress
 * @property {(token: string) => Promise<bigint>} getTokenBalance
 * @property {(typedData: TypedData) => Promise<string>} signTypedData Governed by Core policies.
 */

/**
 * @typedef {Object} NetworkConfig
 * @property {NetworkId} network
 * @property {() => Promise<X402Account>} getAccount
 */

/**
 * @typedef {Object} TypedData
 * @property {Record<string, unknown>} domain
 * @property {Record<string, Array<{ name: string, type: string }>>} types
 * @property {string} primaryType
 * @property {Record<string, unknown>} message
 */

/**
 * App rules. Amounts are bigint in minimum units (0.02 USDC = 20_000n).
 * @typedef {Object} Rules
 * @property {string[]} allowedOrigins
 * @property {string[]} allowedRecipients
 * @property {Record<string, bigint>} maxPerPayment By logical asset.
 * @property {number} maxValiditySeconds Default for the demo: 300.
 */

/**
 * @typedef {Object} BudgetConfig
 * @property {string} id Stable per app scope (`budgetId`).
 * @property {Record<string, bigint>} dailyLimits By logical asset, per UTC day.
 * @property {SpendStore} store
 */

/**
 * Flat object handed to the authorizer and to policies. No URL, Headers, SDK or AbortSignal inside.
 * @typedef {Object} PaymentIntent
 * @property {string} paymentId
 * @property {'GET'} method
 * @property {string} origin Origin of the effective first request, never the one declared by the offer.
 * @property {string} path
 * @property {2} x402Version
 * @property {'exact'} scheme
 * @property {NetworkId} network
 * @property {string} asset Token contract address.
 * @property {string} assetId Logical asset, e.g. 'USDC'.
 * @property {string} payer
 * @property {string} payTo
 * @property {bigint} amount
 * @property {number} validAfter Unix seconds.
 * @property {number} validBefore Unix seconds.
 * @property {string} nonce 0x-prefixed 32 bytes.
 */

/**
 * @typedef {'pending' | 'settled' | 'rejected' | 'released'} SpendStatus
 */

/**
 * Proof used to close an attempt.
 * @typedef {Object} Evidence
 * @property {'settlement' | 'rejected_before_signing' | 'expired_unsettled'} kind
 * @property {string} [txHash]
 * @property {string} [code] A PaymentErrorCode when kind is 'rejected_before_signing'.
 * @property {string} [detail]
 * @property {'seller' | 'chain'} [source] Only on settlement: the seller's receipt, or the chain. Without it, the settlement is not verified on-chain.
 */

/**
 * What the store persists per attempt.
 * @typedef {Object} SpendEntry
 * @property {string} budgetId
 * @property {string} paymentId
 * @property {string} fingerprint Stable hash of method + normalized URL.
 * @property {string} utcDay 'YYYY-MM-DD' of the authorization. Later confirmation keeps this day.
 * @property {NetworkId} network
 * @property {string} assetId
 * @property {string} contract
 * @property {bigint} amount
 * @property {string} payer
 * @property {string} payTo
 * @property {number} validAfter
 * @property {number} validBefore
 * @property {string} nonce
 * @property {SpendStatus} status
 * @property {Evidence} [evidence]
 * @property {string} [reason] Why the attempt is still pending, from the last client or reconcile run.
 */

/**
 * @typedef {Object} SpendKey
 * @property {string} budgetId
 * @property {string} paymentId
 */

/**
 * @typedef {Object} ReserveLimits
 * @property {bigint} dailyLimit For the logical asset of the entry.
 * @property {bigint} observedBalance Token balance read from the chain before reserving.
 */

/**
 * @typedef {{ outcome: 'won', entry: SpendEntry }
 *   | { outcome: 'existing', entry: SpendEntry }
 *   | { outcome: 'conflict', entry: SpendEntry }
 *   | { outcome: 'limit_exceeded', code: 'DAILY_BUDGET_EXCEEDED' | 'NO_FUNDED_NETWORK' }} ReserveResult
 */

/**
 * Owned by the app. Every transition is atomic and idempotent.
 * `reservePending` is one atomic step: look up the key, check the limits and insert if absent
 * (e.g. a unique key on budgetId + paymentId), so simultaneous calls with the same key get exactly one `won`.
 * @typedef {Object} SpendStore
 * @property {(key: SpendKey) => Promise<SpendEntry | null>} get
 * @property {(query: { payer: string, network: NetworkId, asset: string }) => Promise<bigint>} getReserved Open reservations, including previous days.
 * @property {(entry: Omit<SpendEntry, 'status' | 'evidence'>, limits: ReserveLimits) => Promise<ReserveResult>} reservePending
 * @property {(key: SpendKey, evidence: Evidence) => Promise<SpendEntry>} confirm pending -> settled
 * @property {(key: SpendKey, evidence: Evidence) => Promise<SpendEntry>} release pending -> rejected | released, by evidence.kind
 * @property {(key: SpendKey, reason: string) => Promise<SpendEntry>} notePending Records why a pending attempt is still pending. A closed entry is returned as it is.
 * @property {(key: SpendKey, evidence: Evidence) => Promise<SpendEntry>} verifySettlement settled without source 'chain' -> same status, evidence replaced by the chain's (source 'chain'). Any other entry is returned as it is.
 */

/**
 * @typedef {Object} PaymentEvent
 * @property {'rejected' | 'signed' | 'pending' | 'settled' | 'released'} type
 * @property {string} paymentId
 * @property {NetworkId} [network]
 * @property {string} [assetId]
 * @property {bigint} [amount]
 * @property {string} [code]
 * @property {string} [txHash]
 * @property {string} [reason] Why the payment is pending; never carries the URL.
 */

/**
 * Result of client.fetch and client.payments.reconcile.
 * @typedef {{ status: 'free', response: Response }
 *   | { status: 'settled', paymentId: string, payment: Omit<PaymentIntent, 'origin' | 'path'> & { origin?: string, path?: string }, txHash?: string, response?: Response }
 *   | { status: 'pending', paymentId: string, reason: string }
 *   | { status: 'rejected', paymentId: string, error: import('./errors.js').PaymentError }
 *   | { status: 'released', paymentId: string, evidence: Evidence }} PaymentResult
 */

/**
 * Read-only chain access used to settle or release an uncertain attempt.
 * @typedef {Object} ChainView
 * @property {(q: { network: NetworkId, contract: string, payer: string, nonce: string }) => Promise<boolean>} isAuthorizationUsed EIP-3009 `authorizationState`.
 * @property {(q: { network: NetworkId, contract: string, payer: string, payTo: string, amount: bigint, nonce: string, txHash?: string }) => Promise<{ matches: boolean, canceled?: boolean, txHash?: string }>} findTransfer Transfer evidence matching payer, recipient and amount. `canceled`: the payer canceled the authorization (EIP-3009 AuthorizationCanceled); never true with `matches`.
 * @property {(network: NetworkId) => Promise<number>} getConfirmedTimestamp Unix seconds at the configured confirmation level. Never the local clock.
 */

export {}
