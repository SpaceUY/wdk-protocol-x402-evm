/**
 * @param {X402ClientConfig} config
 * @returns {X402Client}
 */
export function createX402Client(config: X402ClientConfig): X402Client;
export type NetworkConfig = import("../types.js").NetworkConfig;
export type AssetInfo = import("../types.js").AssetInfo;
export type Rules = import("../types.js").Rules;
export type BudgetConfig = import("../types.js").BudgetConfig;
export type ChainView = import("../types.js").ChainView;
export type PaymentEvent = import("../types.js").PaymentEvent;
export type PaymentIntent = import("../types.js").PaymentIntent;
export type PaymentResult = import("../types.js").PaymentResult;
export type SpendEntry = import("../types.js").SpendEntry;
export type Authorizer = import("../authorization/create-authorizer.js").Authorizer;
export type X402Codec = import("./x402-codec.js").X402Codec;
export type X402ClientConfig = {
    /**
     * Ordered by preference.
     */
    networks: NetworkConfig[];
    assets: AssetInfo[];
    rules: Rules;
    budget: BudgetConfig;
    chain: ChainView;
    /**
     * The client waits for it, so the audit trail is ordered before the next step: keep it fast. Its errors are swallowed.
     */
    onPaymentEvent?: (event: PaymentEvent) => void | Promise<void>;
    /**
     * Defaults to createX402Codec.
     */
    createCodec?: () => X402Codec;
    fetch?: typeof fetch;
    /**
     * Limit for each request to the seller, body included. Defaults to 60 seconds.
     */
    requestTimeoutMs?: number;
    /**
     * Defaults to createAuthorizer(config). Pass createNativeAuthorizer(...) to use WDK Core.
     */
    authorizer?: Authorizer;
    /**
     * Clock in milliseconds. Defaults to Date.now. For tests.
     */
    now?: () => number;
};
export type X402Client = {
    fetch: (url: string, options: {
        paymentId: string;
        signal?: AbortSignal;
    }) => Promise<PaymentResult>;
    payments: {
        reconcile: (paymentId: string) => Promise<PaymentResult>;
    };
};
