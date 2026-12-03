// Owner: Dev 2 (B1). Consumed by: client (Dev 2).
// Isolates the x402 SDK so it can be swapped if the pinned version does not work.

/** @typedef {import('../types.js').NetworkId} NetworkId */
/** @typedef {import('../types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('../types.js').TypedData} TypedData */

/**
 * One payment option from a 402, already normalized. Amount in minimum units.
 * @typedef {Object} X402Option
 * @property {string} scheme
 * @property {NetworkId} network
 * @property {string} asset Token contract address.
 * @property {bigint} amount
 * @property {string} payTo
 * @property {number} maxTimeoutSeconds
 * @property {unknown} raw Untouched option, for the codec only.
 */

/**
 * @typedef {Object} X402Offer
 * @property {number} x402Version
 * @property {X402Option[]} accepts
 */

/**
 * @typedef {Object} X402Receipt
 * @property {boolean} success
 * @property {NetworkId} network
 * @property {string} payer
 * @property {string} [txHash]
 */

/**
 * @typedef {Object} X402Codec
 * @property {(response: Response) => Promise<X402Offer>} readOffer Reads the 402.
 * @property {(args: { option: X402Option, intent: PaymentIntent, sign: (typedData: TypedData) => Promise<string> }) => Promise<Record<string, string>>} buildPayment Returns the headers for the authorized retry. `sign` is the only way to get a signature.
 * @property {(response: Response) => Promise<X402Receipt | null>} readReceipt Null when the receipt is missing.
 */

/**
 * Creates one codec. The client creates one per attempt, so the SDK state is never shared.
 * @returns {X402Codec}
 */
export function createX402Codec () {
  // TODO(B1): wrap the official x402 SDK (v2, exact, EIP-3009).
  throw new Error('Not implemented')
}
