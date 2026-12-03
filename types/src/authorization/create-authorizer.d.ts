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
export function createAuthorizer(config: {
    networks: NetworkConfig[];
    assets: AssetInfo[];
    rules: Rules;
    budget: BudgetConfig;
}): Authorizer;
export type PaymentIntent = import("../types.js").PaymentIntent;
export type TypedData = import("../types.js").TypedData;
export type SpendEntry = import("../types.js").SpendEntry;
export type Rules = import("../types.js").Rules;
export type BudgetConfig = import("../types.js").BudgetConfig;
export type AssetInfo = import("../types.js").AssetInfo;
export type NetworkConfig = import("../types.js").NetworkConfig;
export type PaymentError = import("../errors.js").PaymentError;
export type AuthorizeRequest = {
    intent: PaymentIntent;
    fingerprint: string;
    /**
     * EIP-712 payload the codec built for this intent.
     */
    typedData: TypedData;
    observedBalance: bigint;
};
/**
 * A known denial comes back as `rejected` (zero signatures). Infra failures throw with `cause`.
 */
export type AuthorizeResult = {
    status: "signed";
    signature: string;
    entry: SpendEntry;
} | {
    status: "existing";
    entry: SpendEntry;
} | {
    status: "rejected";
    error: PaymentError;
};
export type Authorizer = {
    authorizePayment: (request: AuthorizeRequest) => Promise<AuthorizeResult>;
};
