// Owner: Dev 2 (B2). Consumed by: client (Dev 2).
// The authorizer (Dev 1) is the source of truth for the rules; this only picks, so it never replaces those checks.

import { CLOCK_SKEW_SECONDS, sameAddress } from '../common.js'
import { PaymentError } from '../errors.js'

/** @typedef {import('../types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').SpendStore} SpendStore */
/** @typedef {import('../client/x402-codec.js').X402Option} X402Option */

/**
 * @typedef {{ status: 'selected', option: X402Option, asset: AssetInfo, payer: string, observedBalance: bigint }
 *   | { status: 'rejected', error: PaymentError }} SelectionResult
 */

/**
 * The catalog asset of a usable offer, or the error that says why the offer is discarded.
 * @param {X402Option} option
 * @param {{ networks: NetworkConfig[], assets: AssetInfo[], rules: Rules }} context
 * @returns {AssetInfo | PaymentError}
 */
function assetOrDiscard (option, { networks, assets, rules }) {
  if (option.scheme !== 'exact') return new PaymentError('UNSUPPORTED_SCHEME', `Scheme ${option.scheme} is not supported`)
  if (!networks.some(({ network }) => network === option.network)) {
    return new PaymentError('NO_FUNDED_NETWORK', `Network ${option.network} is not configured`)
  }
  const asset = assets.find(({ network, contract }) => network === option.network && sameAddress(contract, option.asset))
  if (!asset) return new PaymentError('UNSUPPORTED_ASSET', `Token ${option.asset} is not in the catalog for ${option.network}`)
  if (!rules.allowedRecipients.some((recipient) => sameAddress(recipient, option.payTo))) {
    return new PaymentError('RECIPIENT_NOT_ALLOWED', `Recipient ${option.payTo} is not allowed`)
  }
  const limit = rules.maxPerPayment[asset.logicalAsset]
  if (limit === undefined || option.amount > limit) {
    return new PaymentError('AMOUNT_ABOVE_LIMIT', `Amount ${option.amount} is above the limit per payment for ${asset.logicalAsset}`)
  }
  // An offer of CLOCK_SKEW_SECONDS or less would be signed already expired; a fraction is not a valid timestamp.
  if (!Number.isInteger(option.maxTimeoutSeconds) || option.maxTimeoutSeconds <= CLOCK_SKEW_SECONDS) {
    return new PaymentError('UNSUPPORTED_SCHEME', `The offer asks for ${option.maxTimeoutSeconds}s of validity, which cannot be paid: it must be a whole number above ${CLOCK_SKEW_SECONDS}s`)
  }
  if (option.maxTimeoutSeconds > rules.maxValiditySeconds) {
    return new PaymentError('AUTHORIZATION_TOO_LONG', `The offer asks for ${option.maxTimeoutSeconds}s of validity, the maximum is ${rules.maxValiditySeconds}s`)
  }
  return asset
}

/**
 * Picks the first configured network whose compatible option has free balance
 * (balance read from the chain minus open reservations). NO_FUNDED_NETWORK if none.
 * @param {{ options: X402Option[], networks: NetworkConfig[], assets: AssetInfo[], rules: Rules, store: SpendStore }} args
 * @returns {Promise<SelectionResult>}
 */
export async function selectFundedOption ({ options, networks, assets, rules, store }) {
  const candidates = []
  const discarded = []
  for (const option of options) {
    const verdict = assetOrDiscard(option, { networks, assets, rules })
    if (verdict instanceof PaymentError) discarded.push(verdict)
    else candidates.push({ option, asset: verdict })
  }
  if (!candidates.length) {
    return { status: 'rejected', error: discarded[0] ?? new PaymentError('NO_FUNDED_NETWORK', 'The offer has no payment options') }
  }

  const shortfalls = []
  for (const { network, getAccount } of networks) {
    const inNetwork = candidates.filter(({ option }) => option.network === network)
    if (!inNetwork.length) continue

    const account = await getAccount()
    const payer = await account.getAddress()
    for (const { option, asset } of inNetwork) {
      const observedBalance = await account.getTokenBalance(asset.contract)
      const reserved = await store.getReserved({ payer, network, asset: asset.contract })
      const free = observedBalance - reserved
      if (free >= option.amount) return { status: 'selected', option, asset, payer, observedBalance }
      shortfalls.push(`${network}: free ${free}, needs ${option.amount}`)
    }
  }

  return {
    status: 'rejected',
    error: new PaymentError('NO_FUNDED_NETWORK', `No configured network has free balance for this offer (${shortfalls.join('; ')})`)
  }
}
