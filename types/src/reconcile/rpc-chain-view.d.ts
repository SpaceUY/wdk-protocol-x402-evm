/**
 * ChainView over JSON-RPC with the global fetch. Every read of one call uses the same confirmed block: latest minus `confirmations`, never lower than one already used on that network.
 * The log search covers the last `lookbackBlocks` blocks: an older authorization is not found and stays pending.
 * @param {{ rpcUrls: Record<NetworkId, string>, confirmations?: number, lookbackBlocks?: number, fetch?: typeof fetch }} config
 * @returns {ChainView}
 */
export function createRpcChainView({ rpcUrls, confirmations, lookbackBlocks, fetch: injected }: {
    rpcUrls: Record<NetworkId, string>;
    confirmations?: number;
    lookbackBlocks?: number;
    fetch?: typeof fetch;
}): ChainView;
/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').NetworkId} NetworkId */
export const AUTHORIZATION_STATE_SELECTOR: "0xe94a0102";
export const AUTHORIZATION_USED_TOPIC: "0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5";
export const TRANSFER_TOPIC: "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
export type ChainView = import("../types.js").ChainView;
export type NetworkId = import("../types.js").NetworkId;
