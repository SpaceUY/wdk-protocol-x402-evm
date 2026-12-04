/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/**
 * Tokens the module knows how to pay with. Values come from `getDefaultAsset` in @x402/evm.
 * @type {AssetInfo[]}
 */
export const ASSET_CATALOG: AssetInfo[];
export type AssetInfo = import("../types.js").AssetInfo;
