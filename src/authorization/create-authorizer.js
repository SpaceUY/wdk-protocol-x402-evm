// Owner: Dev 1 (A3). Consumed by: client (Dev 2).

/** @typedef {import('../types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('../types.js').TypedData} TypedData */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').BudgetConfig} BudgetConfig */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('../errors.js').PaymentError} PaymentError */

/**
 * @typedef {Object} AuthorizeRequest
 * @property {PaymentIntent} intent
 * @property {string} fingerprint
 * @property {TypedData} typedData EIP-712 payload the codec built for this intent.
 * @property {bigint} observedBalance
 */

/**
 * A known denial comes back as `rejected` (zero signatures). Infra failures throw with `cause`.
 * @typedef {{ status: 'signed', signature: string, entry: SpendEntry }
 *   | { status: 'existing', entry: SpendEntry }
 *   | { status: 'rejected', error: PaymentError }} AuthorizeResult
 */

/**
 * @typedef {Object} Authorizer
 * @property {(request: AuthorizeRequest) => Promise<AuthorizeResult>} authorizePayment
 */

/**
 * Validates the intent, reserves budget, checks the typed data matches, signs once.
 * @param {{ networks: NetworkConfig[], assets: AssetInfo[], rules: Rules, budget: BudgetConfig }} config
 * @returns {Authorizer}
 */
export function createAuthorizer (config) {
  // TODO(A3): validate -> reservePending -> compare EIP-712 -> sign once -> keep pending on ambiguity.
  throw new Error('Not implemented')
}
