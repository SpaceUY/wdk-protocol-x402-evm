/** @typedef {import('../types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').BudgetConfig} BudgetConfig */
/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').PaymentEvent} PaymentEvent */
/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/** @typedef {import('./x402-codec.js').X402Codec} X402Codec */
/**
 * @typedef {Object} X402ClientConfig
 * @property {NetworkConfig[]} networks Ordered by preference.
 * @property {AssetInfo[]} assets
 * @property {Rules} rules
 * @property {BudgetConfig} budget
 * @property {ChainView} chain
 * @property {(event: PaymentEvent) => void | Promise<void>} [onPaymentEvent]
 * @property {() => X402Codec} [createCodec] Defaults to createX402Codec.
 * @property {typeof fetch} [fetch]
 */
/**
 * @typedef {Object} X402Client
 * @property {(url: string, options: { paymentId: string, signal?: AbortSignal }) => Promise<PaymentResult>} fetch
 * @property {{ reconcile: (paymentId: string) => Promise<PaymentResult> }} payments
 */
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
export type PaymentResult = import("../types.js").PaymentResult;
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
    onPaymentEvent?: (event: PaymentEvent) => void | Promise<void>;
    /**
     * Defaults to createX402Codec.
     */
    createCodec?: () => X402Codec;
    fetch?: typeof fetch;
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
