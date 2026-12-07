// The request the client hands to an authorizer.

import { ASSET_CATALOG } from '../../src/networks/asset-catalog.js'

export const NETWORK = 'eip155:84532'
export const ORIGIN = 'https://api.seller.test'
export const PAYER = '0x' + 'aa'.repeat(20)
export const PAY_TO = '0x' + '22'.repeat(20)
const VALID_AFTER = 1_796_400_000 // 2026-12-04 UTC

export const rulesOf = (overrides = {}) => ({
  allowedOrigins: [ORIGIN],
  allowedRecipients: [PAY_TO],
  maxPerPayment: { USDC: 20_000n },
  maxValiditySeconds: 300,
  ...overrides
})

/** @param {{ paymentId?: string, fingerprint?: string, intent?: Record<string, unknown> }} [options] */
export function authorizeRequestOf ({ paymentId = 'p1', fingerprint = 'fp-1', intent: overrides = {} } = {}) {
  const intent = {
    paymentId,
    method: 'GET',
    origin: ORIGIN,
    path: '/report',
    x402Version: 2,
    scheme: 'exact',
    network: NETWORK,
    asset: ASSET_CATALOG[0].contract,
    assetId: 'USDC',
    payer: PAYER,
    payTo: PAY_TO,
    amount: 20_000n,
    validAfter: VALID_AFTER,
    validBefore: VALID_AFTER + 300,
    nonce: '0x' + '33'.repeat(32),
    ...overrides
  }
  const typedData = {
    domain: { name: 'USDC', version: '2', chainId: 84532, verifyingContract: intent.asset },
    types: {
      TransferWithAuthorization: [
        { name: 'from', type: 'address' },
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'validAfter', type: 'uint256' },
        { name: 'validBefore', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' }
      ]
    },
    primaryType: 'TransferWithAuthorization',
    message: {
      from: intent.payer,
      to: intent.payTo,
      value: intent.amount,
      validAfter: BigInt(intent.validAfter),
      validBefore: BigInt(intent.validBefore),
      nonce: intent.nonce
    }
  }
  return { intent, fingerprint, typedData, observedBalance: 1_000_000n }
}
