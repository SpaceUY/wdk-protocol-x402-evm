// Owner: Dev 1 (A3). Consumed by: client (Dev 2).

import { assertLimits, CLOCK_SKEW_SECONDS, sameAddress } from '../common.js'
import { PaymentError } from '../errors.js'

/** @typedef {import('../types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('../types.js').TypedData} TypedData */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../types.js').SpendKey} SpendKey */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').BudgetConfig} BudgetConfig */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('../errors.js').PaymentErrorCodeName} PaymentErrorCodeName */

/**
 * @typedef {Object} AuthorizeRequest
 * @property {PaymentIntent} intent
 * @property {string} fingerprint
 * @property {TypedData} typedData EIP-712 payload the codec built for this intent.
 * @property {bigint} observedBalance
 */

/**
 * A known denial comes back as `rejected` (zero signatures). Infra failures throw with `cause`.
 * @typedef {{ status: 'signed', signature: string, entry: SpendEntry }
 *   | { status: 'existing', entry: SpendEntry }
 *   | { status: 'rejected', error: PaymentError }} AuthorizeResult
 */

/**
 * @typedef {Object} Authorizer
 * @property {(request: AuthorizeRequest) => Promise<AuthorizeResult>} authorizePayment
 */

// Written here on purpose and not imported from the codec: this check must still catch a codec bug.
const TRANSFER_WITH_AUTHORIZATION = [
  { name: 'from', type: 'address' },
  { name: 'to', type: 'address' },
  { name: 'value', type: 'uint256' },
  { name: 'validAfter', type: 'uint256' },
  { name: 'validBefore', type: 'uint256' },
  { name: 'nonce', type: 'bytes32' }
]

const MAX_DATE_SECONDS = 8_640_000_000_000 // the latest instant a JS Date can hold; keeps `utcDay` computable (it adds the clock skew)

const isText = (/** @type {unknown} */ value) => typeof value === 'string' && value.length > 0
const isHex = (/** @type {unknown} */ value, /** @type {number} */ bytes) => typeof value === 'string' && new RegExp(`^0x[0-9a-fA-F]{${bytes * 2}}$`).test(value)

/** @param {PaymentErrorCodeName} code @param {string} message @param {{ cause?: unknown }} [options] @returns {{ status: 'rejected', error: PaymentError }} */
const denied = (code, message, options) => ({ status: 'rejected', error: new PaymentError(code, message, options) })

/**
 * A malformed request is a bug of the caller, not a denial, so it throws.
 * @param {AuthorizeRequest} request
 */
function assertShape ({ intent, fingerprint, typedData, observedBalance }) {
  const problems = [
    ['intent', typeof intent === 'object' && intent !== null],
    ['fingerprint', isText(fingerprint)],
    ['typedData', typeof typedData === 'object' && typedData !== null],
    ['observedBalance', typeof observedBalance === 'bigint'],
    ['paymentId', isText(intent?.paymentId)],
    ['method', intent?.method === 'GET'],
    ['origin', isText(intent?.origin)],
    ['network', isText(intent?.network)],
    ['asset', isText(intent?.asset)],
    ['assetId', isText(intent?.assetId)],
    ['payer', isText(intent?.payer)],
    ['payTo', isText(intent?.payTo)],
    ['amount', typeof intent?.amount === 'bigint' && intent.amount > 0n],
    ['validAfter', Number.isSafeInteger(intent?.validAfter) && intent.validAfter >= 0 && intent.validAfter <= MAX_DATE_SECONDS - CLOCK_SKEW_SECONDS],
    ['validBefore', Number.isSafeInteger(intent?.validBefore) && intent.validBefore > intent.validAfter],
    ['nonce', isHex(intent?.nonce, 32)]
  ].filter(([, valid]) => !valid).map(([field]) => field)

  if (problems.length) throw new TypeError(`Malformed authorize request: ${problems.join(', ')}`)
}

/**
 * The app rules. Returns the catalog asset and its daily limit, or the first denial.
 * @param {PaymentIntent} intent
 * @param {{ networks: NetworkConfig[], assets: AssetInfo[], rules: Rules, budget: BudgetConfig }} config
 * @returns {{ asset: AssetInfo, dailyLimit: bigint } | { denial: ReturnType<typeof denied> }}
 */
function checkRules (intent, { networks, assets, rules, budget }) {
  /** @param {PaymentErrorCodeName} code @param {string} message */
  const deny = (code, message) => ({ denial: denied(code, message) })

  if (intent.x402Version !== 2 || intent.scheme !== 'exact' || !networks.some(({ network }) => network === intent.network)) {
    return deny('UNSUPPORTED_SCHEME', 'Only x402 v2 "exact" on a configured network is supported')
  }
  if (!rules.allowedOrigins.includes(intent.origin)) return deny('ORIGIN_NOT_ALLOWED', 'The origin is not allowed')
  if (!rules.allowedRecipients.some((recipient) => sameAddress(recipient, intent.payTo))) {
    return deny('RECIPIENT_NOT_ALLOWED', 'The recipient is not allowed')
  }

  const asset = assets.find(({ network, contract }) => network === intent.network && sameAddress(contract, intent.asset))
  const maxPerPayment = asset && rules.maxPerPayment[asset.logicalAsset]
  const dailyLimit = asset && budget.dailyLimits[asset.logicalAsset]
  if (!asset || asset.logicalAsset !== intent.assetId || maxPerPayment === undefined || dailyLimit === undefined) {
    return deny('UNSUPPORTED_ASSET', 'The asset is not in the catalog or has no limits configured')
  }

  if (intent.amount > maxPerPayment) return deny('AMOUNT_ABOVE_LIMIT', 'The amount is above the per-payment limit')
  // Measured from the moment of signing: the clock-skew margin before it is not exposure.
  if (intent.validBefore - (intent.validAfter + CLOCK_SKEW_SECONDS) > rules.maxValiditySeconds) {
    return deny('AUTHORIZATION_TOO_LONG', 'The authorization lasts longer than allowed')
  }
  return { asset, dailyLimit }
}

/**
 * Same value, same shape: bigint and number become text, addresses and bytes32 lose their case, object keys are sorted.
 * Extra or missing fields and a different order of the type definitions make the result differ.
 * @param {unknown} value
 * @returns {unknown}
 */
function canonical (value) {
  if (typeof value === 'bigint' || typeof value === 'number') return String(value)
  if (typeof value === 'string') return /^0x([0-9a-fA-F]{40}|[0-9a-fA-F]{64})$/.test(value) ? value.toLowerCase() : value
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, inner]) => [key, canonical(inner)]))
  }
  return value
}

/** @param {unknown} value */
const canonicalJson = (value) => JSON.stringify(canonical(value))

/**
 * The only EIP-3009 message this module signs, rebuilt from the intent and the catalog.
 * @param {PaymentIntent} intent
 * @param {AssetInfo} asset
 * @returns {TypedData}
 */
function expectedTypedData (intent, asset) {
  return {
    domain: { name: asset.eip712Domain.name, version: asset.eip712Domain.version, chainId: Number(intent.network.split(':')[1]), verifyingContract: asset.contract },
    types: { TransferWithAuthorization: TRANSFER_WITH_AUTHORIZATION },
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
}

/**
 * A store or account failure is infrastructure: it throws and keeps the original as `cause`.
 * @template T
 * @param {string} what
 * @param {() => Promise<T>} action
 * @returns {Promise<T>}
 */
async function infra (what, action) {
  try {
    return await action()
  } catch (cause) {
    throw new Error(`Authorizer failed while ${what}`, { cause })
  }
}

/**
 * Validates the intent, reserves budget, checks the typed data matches, signs once.
 * @param {{ networks: NetworkConfig[], assets: AssetInfo[], rules: Rules, budget: BudgetConfig }} config
 * @returns {Authorizer}
 */
export function createAuthorizer (config) {
  assertLimits(config.rules, config.budget)
  const { networks, budget } = config
  const { store } = budget

  return {
    async authorizePayment (request) {
      assertShape(request)
      const { intent, fingerprint, typedData, observedBalance } = request

      const checked = checkRules(intent, config)
      if ('denial' in checked) return checked.denial
      const { asset, dailyLimit } = checked

      // Before reserving: if the account is not available, no budget is left reserved.
      const network = /** @type {NetworkConfig} */ (networks.find(({ network: id }) => id === intent.network))
      const account = await infra('getting the account', () => network.getAccount())

      const key = { budgetId: budget.id, paymentId: intent.paymentId }
      const reservation = await infra('reserving', () => store.reservePending({
        ...key,
        fingerprint,
        // validAfter starts CLOCK_SKEW_SECONDS in the past: the day is the one of the moment of signing, not of that margin.
        utcDay: new Date((intent.validAfter + CLOCK_SKEW_SECONDS) * 1000).toISOString().slice(0, 10),
        network: intent.network,
        assetId: intent.assetId,
        contract: intent.asset,
        amount: intent.amount,
        payer: intent.payer,
        payTo: intent.payTo,
        validAfter: intent.validAfter,
        validBefore: intent.validBefore,
        nonce: intent.nonce
      }, { dailyLimit, observedBalance }))

      if (reservation.outcome === 'existing') return { status: 'existing', entry: reservation.entry }
      if (reservation.outcome === 'conflict') return denied('PAYMENT_ID_CONFLICT', 'The paymentId already belongs to another resource')
      if (reservation.outcome === 'limit_exceeded') return denied(reservation.code, 'The payment does not fit the budget or the free balance')
      // Fail closed: only a won reservation may sign, whatever another store implementation answers.
      if (reservation.outcome !== 'won') throw new Error(`The spend store answered an unknown outcome: ${String(reservation.outcome)}`)

      /** Closes our own reservation: from here a denial must not keep budget reserved. */
      const rejectAndRelease = async (/** @type {PaymentErrorCodeName} */ code, /** @type {string} */ message, /** @type {unknown} */ cause) => {
        await infra('releasing', () => store.release(key, { kind: 'rejected_before_signing', code, detail: message }))
        return denied(code, message, cause === undefined ? undefined : { cause })
      }

      const expected = expectedTypedData(intent, asset)
      if (canonicalJson(typedData) !== canonicalJson(expected)) {
        return rejectAndRelease('INTENT_MISMATCH', 'The typed data differs from the intent')
      }

      // Single use: only the call that won the reservation gets here, and the signer has this one call site.
      // It signs the object rebuilt from the intent, never the caller's: what is signed is what was approved,
      // even if the caller's object has getters, toJSON or inherited fields that the comparison cannot see.
      try {
        const signature = await account.signTypedData(expected)
        if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]+$/.test(signature)) {
          throw new Error('The signer did not return a hex signature')
        }
        return { status: 'signed', signature, entry: reservation.entry }
      } catch (error) {
        // Seen in A1 (docs/compat.md): a denying policy throws PolicyViolationError and nothing was signed. This relies on that
        // name: a denial wrapped under another name lands in the branch below and stays pending until reconciled (the safe side).
        if (/** @type {Error} */ (error)?.name === 'PolicyViolationError') {
          return rejectAndRelease('POLICY_DENIED', 'A policy denied the signature', error)
        }
        throw new Error('The signer failed in an unknown way; the payment stays pending', { cause: error })
      }
    }
  }
}
