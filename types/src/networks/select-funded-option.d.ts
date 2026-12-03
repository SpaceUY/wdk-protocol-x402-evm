/** @typedef {import('../types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').SpendStore} SpendStore */
/** @typedef {import('../client/x402-codec.js').X402Option} X402Option */
/** @typedef {import('../errors.js').PaymentError} PaymentError */
/**
 * @typedef {{ status: 'selected', option: X402Option, asset: AssetInfo, payer: string, observedBalance: bigint }
 *   | { status: 'rejected', error: PaymentError }} SelectionResult
 */
/**
 * Picks the first configured network whose compatible option has free balance
 * (balance read from the chain minus open reservations). NO_FUNDED_NETWORK if none.
 * @param {{ options: X402Option[], networks: NetworkConfig[], assets: AssetInfo[], rules: Rules, store: SpendStore }} args
 * @returns {Promise<SelectionResult>}
 */
export function selectFundedOption(args: {
    options: X402Option[];
    networks: NetworkConfig[];
    assets: AssetInfo[];
    rules: Rules;
    store: SpendStore;
}): Promise<SelectionResult>;
export type NetworkConfig = import("../types.js").NetworkConfig;
export type AssetInfo = import("../types.js").AssetInfo;
export type Rules = import("../types.js").Rules;
export type SpendStore = import("../types.js").SpendStore;
export type X402Option = import("../client/x402-codec.js").X402Option;
export type PaymentError = import("../errors.js").PaymentError;
export type SelectionResult = {
    status: "selected";
    option: X402Option;
    asset: AssetInfo;
    payer: string;
    observedBalance: bigint;
} | {
    status: "rejected";
    error: PaymentError;
};
