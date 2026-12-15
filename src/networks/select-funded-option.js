// Owner: Dev 2 (B2). Consumed by: client (Dev 2).
// The authorizer (Dev 1) is the source of truth for the rules; this only picks, so it never replaces those checks.

import { sameAddress } from '../common.js'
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

// Signers reject other spellings (wrong checksum, `0X`), and by then the budget is already reserved.
const isAddress = (/** @type {string} */ value) => /^0x[0-9a-fA-F]{40}$/.test(value)

/**
 * The catalog asset of a usable offer and the offer with its recipient as the allowlist spells it,
 * or the error that says why the offer is discarded.
 * @param {X402Option} option
 * @param {{ networks: NetworkConfig[], assets: AssetInfo[], rules: Rules }} context
 * @returns {{ asset: AssetInfo, option: X402Option } | PaymentError}
 */
function assetOrDiscard (option, { networks, assets, rules }) {
  if (option.scheme !== 'exact') return new PaymentError('UNSUPPORTED_SCHEME', `Scheme ${option.scheme} is not supported`)
  if (!networks.some(({ network }) => network === option.network)) {
    return new PaymentError('NO_FUNDED_NETWORK', `Network ${option.network} is not configured`)
  }
  const asset = isAddress(option.asset) && assets.find(({ network, contract }) => network === option.network && sameAddress(contract, option.asset))
  if (!asset) return new PaymentError('UNSUPPORTED_ASSET', `Token ${option.asset} is not in the catalog for ${option.network}`)
  const payTo = isAddress(option.payTo) && rules.allowedRecipients.find((recipient) => sameAddress(recipient, option.payTo))
  if (!payTo) {
    return new PaymentError('RECIPIENT_NOT_ALLOWED', `Recipient ${option.payTo} is not allowed`)
  }
  const limit = rules.maxPerPayment[asset.logicalAsset]
  if (limit === undefined || option.amount > limit) {
    return new PaymentError('AMOUNT_ABOVE_LIMIT', `Amount ${option.amount} is above the limit per payment for ${asset.logicalAsset}`)
  }
  // A fraction is not a valid timestamp.
  if (!Number.isInteger(option.maxTimeoutSeconds) || option.maxTimeoutSeconds <= 0) {
    return new PaymentError('UNSUPPORTED_SCHEME', `The offer asks for ${option.maxTimeoutSeconds}s of validity, which cannot be paid: it must be a whole number above 0`)
  }
  if (option.maxTimeoutSeconds > rules.maxValiditySeconds) {
    return new PaymentError('AUTHORIZATION_TOO_LONG', `The offer asks for ${option.maxTimeoutSeconds}s of validity, the maximum is ${rules.maxValiditySeconds}s`)
  }
  return { asset, option: { ...option, payTo } }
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
    else candidates.push(verdict)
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
