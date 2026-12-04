// Owner: Dev 2 (B2). Consumed by: network selection (B2) and client (Dev 2).

/** @typedef {import('../types.js').AssetInfo} AssetInfo */

/**
 * Tokens the module knows how to pay with. Values come from `getDefaultAsset` in @x402/evm.
 * @type {AssetInfo[]}
 */
export const ASSET_CATALOG = [
  {
    network: 'eip155:84532',
    contract: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    logicalAsset: 'USDC',
    decimals: 6,
    eip712Domain: { name: 'USDC', version: '2' }
  }
]
