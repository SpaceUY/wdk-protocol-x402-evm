// Owner: Dev 2 (B4, B5). This is the public entry point of the package.

import { createAuthorizer } from '../authorization/create-authorizer.js'
import { PaymentError } from '../errors.js'
import { emitPaymentEvent } from '../events/emit-payment-event.js'
import { selectFundedOption } from '../networks/select-funded-option.js'
import { reconcilePayment } from '../reconcile/reconcile-payment.js'
import { resultOf } from './payment-result.js'
import { createX402Codec } from './x402-codec.js'

/** @typedef {import('../types.js').NetworkConfig} NetworkConfig */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').BudgetConfig} BudgetConfig */
/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').PaymentEvent} PaymentEvent */
/** @typedef {import('../types.js').PaymentIntent} PaymentIntent */
/** @typedef {import('../types.js').PaymentResult} PaymentResult */
/** @typedef {import('../types.js').SpendEntry} SpendEntry */
/** @typedef {import('../authorization/create-authorizer.js').Authorizer} Authorizer */
/** @typedef {import('./x402-codec.js').X402Codec} X402Codec */

/**
 * @typedef {Object} X402ClientConfig
 * @property {NetworkConfig[]} networks Ordered by preference.
 * @property {AssetInfo[]} assets
 * @property {Rules} rules
 * @property {BudgetConfig} budget
 * @property {ChainView} chain
 * @property {(event: PaymentEvent) => void | Promise<void>} [onPaymentEvent] The client waits for it, so the audit trail is ordered before the next step: keep it fast. Its errors are swallowed.
 * @property {() => X402Codec} [createCodec] Defaults to createX402Codec.
 * @property {typeof fetch} [fetch]
 * @property {Authorizer} [authorizer] Defaults to createAuthorizer(config). Tests inject a fake one to isolate the client.
 * @property {() => number} [now] Clock in milliseconds. Defaults to Date.now. For tests.
 */

/**
 * @typedef {Object} X402Client
 * @property {(url: string, options: { paymentId: string, signal?: AbortSignal }) => Promise<PaymentResult>} fetch
 * @property {{ reconcile: (paymentId: string) => Promise<PaymentResult> }} payments
 */

// shortcut: the validity starts 10s in the past to absorb clock skew with the chain; make it a config option if a deployment needs another value.
const CLOCK_SKEW_SECONDS = 10

const sameAddress = (a, b) => a.toLowerCase() === b.toLowerCase()
const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
const isRedirect = (response) => response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)

// The authorizer says this paymentId already has an attempt: the client answers with that state.
class ExistingPayment extends Error {
  /** @param {SpendEntry} entry */
  constructor (entry) {
    super('The paymentId already has an attempt')
    this.entry = entry
  }
}

/**
 * Same method and same resource give the same hash, whatever the order of the query params. The hash never leaves the module.
 * @param {URL} target
 */
async function fingerprintOf (target) {
  const normalized = new URL(target.href)
  normalized.hash = ''
  normalized.searchParams.sort()
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`GET ${normalized.href}`))
  return toHex(new Uint8Array(digest))
}

const STORE_METHODS = ['get', 'getReserved', 'reservePending', 'confirm', 'release']
const isNonEmptyList = (value) => Array.isArray(value) && value.length > 0
const isBigintMap = (value) => value !== null && typeof value === 'object' && Object.values(value).every((amount) => typeof amount === 'bigint')

// Fails when the client is created, not at the first payment: a bad rule would otherwise end as a confusing rejection.
/** @param {X402ClientConfig} config */
function assertValidConfig ({ networks, assets, rules, budget, chain }) {
  const problem = (/** @type {string} */ message) => { throw new Error(`Invalid client config: ${message}`) }
  if (!isNonEmptyList(networks) || !networks.every((entry) => typeof entry?.network === 'string' && typeof entry.getAccount === 'function')) {
    problem('networks must be a non-empty list of { network, getAccount }')
  }
  if (!isNonEmptyList(assets)) problem('assets must be a non-empty list')
  if (!Array.isArray(rules?.allowedOrigins)) problem('rules.allowedOrigins must be a list')
  if (!Array.isArray(rules.allowedRecipients)) problem('rules.allowedRecipients must be a list')
  if (!isBigintMap(rules.maxPerPayment)) problem('rules.maxPerPayment must map each asset to a bigint')
  if (!Number.isSafeInteger(rules.maxValiditySeconds) || rules.maxValiditySeconds <= 0) problem('rules.maxValiditySeconds must be a positive integer')
  if (typeof budget?.id !== 'string' || budget.id === '') problem('budget.id must be a non-empty string')
  if (!isBigintMap(budget.dailyLimits)) problem('budget.dailyLimits must map each asset to a bigint')
  if (!STORE_METHODS.every((method) => typeof budget.store?.[method] === 'function')) problem(`budget.store must implement ${STORE_METHODS.join(', ')}`)
  if (chain === null || typeof chain !== 'object') problem('chain must be an object')
}

/**
 * @param {X402ClientConfig} config
 * @returns {X402Client}
 */
export function createX402Client (config) {
  assertValidConfig(config)
  const { networks, assets, rules, budget, onPaymentEvent, createCodec = createX402Codec, now = Date.now } = config
  const { store } = budget
  const doFetch = config.fetch ?? ((input, init) => globalThis.fetch(input, init))
  const authorizer = config.authorizer ?? createAuthorizer({ networks, assets, rules, budget })
  const emit = (/** @type {PaymentEvent} */ event) => emitPaymentEvent(onPaymentEvent, event)
  /** @type {Map<string, Promise<PaymentResult>>} */
  const reconciling = new Map()

  /** @param {string} paymentId @param {PaymentError} error @returns {Promise<PaymentResult>} */
  async function rejected (paymentId, error) {
    await emit({ type: 'rejected', paymentId, code: error.code })
    return { status: 'rejected', paymentId, error }
  }

  // The reservation stays open: only B5 can close it, and only with evidence.
  /** @param {PaymentIntent} intent @param {string} reason @returns {Promise<PaymentResult>} */
  async function pending (intent, reason) {
    const { paymentId, network, assetId, amount } = intent
    await emit({ type: 'pending', paymentId, network, assetId, amount })
    return { status: 'pending', paymentId, reason }
  }

  /**
   * Builds the intent and the authorized headers. A PaymentError here means no signature was made.
   * @param {X402Codec} codec
   * @param {Response} offerResponse
   * @param {URL} target
   * @param {string} paymentId
   * @param {string} fingerprint
   */
  async function authorize (codec, offerResponse, target, paymentId, fingerprint) {
    const offer = await codec.readOffer(offerResponse)
    const selection = await selectFundedOption({ options: offer.accepts, networks, assets, rules, store })
    if (selection.status === 'rejected') throw selection.error
    const { option, asset, payer, observedBalance } = selection

    const validAfter = Math.floor(now() / 1000) - CLOCK_SKEW_SECONDS
    /** @type {PaymentIntent} */
    const intent = {
      paymentId,
      method: 'GET',
      origin: target.origin,
      path: target.pathname,
      x402Version: 2,
      scheme: 'exact',
      network: option.network,
      asset: asset.contract,
      assetId: asset.logicalAsset,
      payer,
      payTo: option.payTo,
      amount: option.amount,
      validAfter,
      validBefore: validAfter + Math.min(option.maxTimeoutSeconds, rules.maxValiditySeconds),
      nonce: '0x' + toHex(globalThis.crypto.getRandomValues(new Uint8Array(32)))
    }

    const headers = await codec.buildPayment({
      option,
      intent,
      sign: async (typedData) => {
        const result = await authorizer.authorizePayment({ intent, fingerprint, typedData, observedBalance })
        if (result.status === 'rejected') throw result.error
        if (result.status === 'existing') throw new ExistingPayment(result.entry)
        await emit({ type: 'signed', paymentId, network: intent.network, assetId: intent.assetId, amount: intent.amount })
        return result.signature
      }
    })
    return { intent, headers }
  }

  // From here the reservation is open: anything that is not a confirmed receipt is pending, never a failure.
  /** @param {{ codec: X402Codec, url: string, signal?: AbortSignal, key: import('../types.js').SpendKey, intent: PaymentIntent, headers: Record<string, string> }} args @returns {Promise<PaymentResult>} */
  async function submit ({ codec, url, signal, key, intent, headers }) {
    try {
      const response = await doFetch(url, { method: 'GET', headers, redirect: 'manual', signal })
      if (isRedirect(response)) return await pending(intent, 'The seller answered the authorized request with a redirect')

      const receipt = await codec.readReceipt(response)
      if (!receipt) return await pending(intent, 'The response has no readable receipt')
      if (!receipt.success || receipt.network !== intent.network || !sameAddress(receipt.payer, intent.payer)) {
        return await pending(intent, 'The receipt does not match this payment')
      }

      await store.confirm(key, { kind: 'settlement', txHash: receipt.txHash })
      const { paymentId, network, assetId, amount } = intent
      await emit({ type: 'settled', paymentId, network, assetId, amount, txHash: receipt.txHash })
      return { status: 'settled', paymentId, payment: intent, txHash: receipt.txHash, response }
    } catch (error) {
      // Only the error name: its message can carry the URL.
      return pending(intent, `The authorized request did not complete (${error?.name ?? 'Error'})`)
    }
  }

  return {
    async fetch (url, { paymentId, signal }) {
      const target = new URL(url)
      const key = { budgetId: budget.id, paymentId }
      const fingerprint = await fingerprintOf(target)

      const known = await store.get(key)
      if (known) {
        if (known.fingerprint === fingerprint) return resultOf(known, target)
        return rejected(paymentId, new PaymentError('PAYMENT_ID_CONFLICT', 'The paymentId was already used for another resource'))
      }

      let first
      try {
        first = await doFetch(url, { method: 'GET', redirect: 'manual', signal })
      } catch (cause) {
        throw new Error('The request failed before any payment was made', { cause })
      }
      if (isRedirect(first)) throw new Error('The seller answered with a redirect; redirects are not followed')
      if (first.status !== 402) return { status: 'free', response: first }

      const codec = createCodec()
      let authorized
      try {
        authorized = await authorize(codec, first, target, paymentId, fingerprint)
      } catch (error) {
        if (error instanceof PaymentError) return rejected(paymentId, error)
        if (error instanceof ExistingPayment) return resultOf(error.entry, target)
        // The authorizer may have reserved before failing: if it did, the attempt exists and is uncertain.
        const entry = await store.get(key)
        if (entry) return resultOf(entry, target)
        throw new Error('The payment failed before any attempt was created', { cause: error })
      }
      return submit({ codec, url, signal, key, ...authorized })
    },

    payments: {
      // Two calls at the same time share one run, so the settled or released event is emitted once.
      reconcile: (paymentId) => {
        const running = reconciling.get(paymentId)
        if (running) return running
        const run = reconcilePayment({ key: { budgetId: budget.id, paymentId }, store, chain: config.chain, emit })
          .finally(() => reconciling.delete(paymentId))
        reconciling.set(paymentId, run)
        return run
      }
    }
  }
}
