/**
 * Picks the first configured network whose compatible option has free balance
 * (balance read from the chain minus open reservations). NO_FUNDED_NETWORK if none.
 * @param {{ options: X402Option[], networks: NetworkConfig[], assets: AssetInfo[], rules: Rules, store: SpendStore }} args
 * @returns {Promise<SelectionResult>}
 */
export function selectFundedOption({ options, networks, assets, rules, store }: {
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
import { PaymentError } from '../errors.js';
