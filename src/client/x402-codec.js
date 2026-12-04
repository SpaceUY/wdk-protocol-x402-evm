// Owner: Dev 2 (B1). Consumed by: client (Dev 2).
// Isolates the x402 SDK so it can be swapped if the pinned version does not work.

import { decodePaymentRequiredHeader, decodePaymentResponseHeader, encodePaymentSignatureHeader } from '@x402/core/http'
import { validatePaymentRequired } from '@x402/core/schemas'

import { PaymentError } from '../errors.js'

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

// The SDK's ExactEvmScheme picks its own random nonce and a clock-based validBefore, and we need both fixed
// in the intent before signing. So the SDK is used for the wire format; the authorization is built here.
// Same fields as `authorizationTypes` in @x402/evm. A test keeps both in sync.
const AUTHORIZATION_TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' }
  ]
}

const sameAddress = (a, b) => a.toLowerCase() === b.toLowerCase()

/** @typedef {import('@x402/core/types').PaymentRequirements} SdkRequirements */

/**
 * @param {SdkRequirements} raw
 * @returns {X402Option}
 */
function toOption (raw) {
  if (!/^\d+$/.test(raw.amount)) throw new Error(`Invalid amount in offer: ${raw.amount}`)
  return {
    scheme: raw.scheme,
    network: raw.network,
    asset: raw.asset,
    amount: BigInt(raw.amount),
    payTo: raw.payTo,
    maxTimeoutSeconds: raw.maxTimeoutSeconds,
    raw
  }
}

/** @param {X402Option} option @param {PaymentIntent} intent */
function assertIntentMatchesOption (option, intent) {
  const differences = [
    ['x402Version', intent.x402Version === 2],
    ['scheme', intent.scheme === 'exact' && option.scheme === 'exact'],
    ['network', intent.network === option.network],
    ['asset', sameAddress(intent.asset, option.asset)],
    ['payTo', sameAddress(intent.payTo, option.payTo)],
    ['amount', intent.amount === option.amount]
  ].filter(([, matches]) => !matches).map(([field]) => field)

  if (differences.length) throw new PaymentError('INTENT_MISMATCH', `The intent differs from the offer in: ${differences.join(', ')}`)
}

/** @param {NetworkId} network */
function evmChainId (network) {
  const match = /^eip155:(\d+)$/.exec(network)
  if (!match) throw new PaymentError('UNSUPPORTED_SCHEME', `Not an EVM network: ${network}`)
  return Number(match[1])
}

/**
 * Creates one codec. The client creates one per attempt; it keeps no state, so attempts never share any.
 * @returns {X402Codec}
 */
export function createX402Codec () {
  return {
    async readOffer (response) {
      if (response.status !== 402) throw new Error(`Expected a 402 response, got ${response.status}`)
      const header = response.headers.get('PAYMENT-REQUIRED')
      if (!header) throw new Error('The 402 has no PAYMENT-REQUIRED header')

      let offer
      try {
        offer = decodePaymentRequiredHeader(header)
        if (offer.x402Version === 2) validatePaymentRequired(offer)
      } catch (cause) {
        throw new Error('Invalid PAYMENT-REQUIRED header', { cause })
      }
      if (offer.x402Version !== 2) throw new Error(`Unsupported x402 version: ${offer.x402Version}`)

      return { x402Version: 2, accepts: offer.accepts.map(toOption) }
    },

    async buildPayment ({ option, intent, sign }) {
      assertIntentMatchesOption(option, intent)
      const raw = /** @type {SdkRequirements} */ (option.raw)
      const { name, version } = raw.extra ?? {}
      if (typeof name !== 'string' || typeof version !== 'string') {
        throw new PaymentError('UNSUPPORTED_ASSET', 'The offer has no EIP-712 domain for the token')
      }

      // shortcut: addresses go as the intent has them (the SDK checksums them), upgrade if the facilitator rejects that in J1.
      const authorization = {
        from: intent.payer,
        to: intent.payTo,
        value: intent.amount,
        validAfter: BigInt(intent.validAfter),
        validBefore: BigInt(intent.validBefore),
        nonce: intent.nonce
      }
      const signature = await sign({
        domain: { name, version, chainId: evmChainId(option.network), verifyingContract: option.asset },
        types: AUTHORIZATION_TYPES,
        primaryType: 'TransferWithAuthorization',
        message: authorization
      })
      if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]+$/.test(signature)) {
        throw new Error('sign did not return a hex signature')
      }

      return {
        'PAYMENT-SIGNATURE': encodePaymentSignatureHeader({
          x402Version: 2,
          accepted: raw,
          payload: {
            authorization: {
              ...authorization,
              value: String(authorization.value),
              validAfter: String(authorization.validAfter),
              validBefore: String(authorization.validBefore)
            },
            signature
          }
        })
      }
    },

    async readReceipt (response) {
      const header = response.headers.get('PAYMENT-RESPONSE')
      if (!header) return null

      let settle
      try {
        settle = decodePaymentResponseHeader(header)
      } catch {
        return null
      }
      if (typeof settle?.success !== 'boolean' || !settle.network || !settle.payer) return null

      return { success: settle.success, network: settle.network, payer: settle.payer, txHash: settle.transaction || undefined }
    }
  }
}
