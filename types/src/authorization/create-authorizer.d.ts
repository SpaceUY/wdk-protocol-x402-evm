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
export type SpendKey = import("../types.js").SpendKey;
export type Rules = import("../types.js").Rules;
export type BudgetConfig = import("../types.js").BudgetConfig;
export type AssetInfo = import("../types.js").AssetInfo;
export type NetworkConfig = import("../types.js").NetworkConfig;
export type PaymentErrorCodeName = import("../errors.js").PaymentErrorCodeName;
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
import { PaymentError } from '../errors.js';
