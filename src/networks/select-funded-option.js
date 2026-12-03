// Owner: Dev 2 (B2). Consumed by: client (Dev 2).
// The authorizer (Dev 1) is the source of truth for the rules; this only picks, so it never replaces those checks.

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
export async function selectFundedOption (args) {
  // TODO(B2): filter scheme/network/asset/recipient/amount/validity -> free balance -> first network wins.
  throw new Error('Not implemented')
}
