import { decodePaymentSignatureHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http'

import { createMemorySpendStore } from '../src/budget/create-memory-spend-store.js'
import { createX402Client } from '../src/client/create-x402-client.js'
import { ASSET_CATALOG } from '../src/networks/asset-catalog.js'
import { PaymentError } from '../src/errors.js'
import { createNativeAuthorizer } from '../src/native/create-native-authorizer.js'
import { X402ProtocolEvm } from '../src/native/x402-protocol-evm.js'
import { createFakeAccount } from './fakes/fake-account.js'
import { createFakeAuthorizer } from './fakes/fake-authorizer.js'
import { createFakeChain } from './fakes/fake-chain.js'
import { createGovernedAccount } from './fakes/fake-governed-account.js'
import { createFakeSpendStore } from './fakes/fake-spend-store.js'

const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const PAY_TO = '0x209693Bc6afc0C5328bA36FaF03C514EF312287C'
const NETWORK = 'eip155:84532'
const SELLER = 'https://seller.example'
const URL_REPORT = `${SELLER}/report?b=2&a=1`
const PAYER = '0x' + 'aa'.repeat(20)
const TX_HASH = '0x' + 'ef'.repeat(32)
const NOW_MS = 1_700_000_000_000
const SIGNATURE = '0x' + 'ab'.repeat(65)

const paymentRequired = (overrides = {}) => ({
  x402Version: 2,
  resource: { url: 'https://other.example/not-the-real-one' },
  accepts: [{
    scheme: 'exact',
    network: NETWORK,
    asset: USDC,
    amount: '20000',
    payTo: PAY_TO,
    maxTimeoutSeconds: 300,
    extra: { name: 'USDC', version: '2' }
  }],
  ...overrides
})

const response402 = (body = paymentRequired()) =>
  new Response('{}', { status: 402, headers: { 'PAYMENT-REQUIRED': encodePaymentRequiredHeader(body) } })

const receipt = (overrides = {}) => ({ success: true, transaction: TX_HASH, network: NETWORK, payer: PAYER, ...overrides })
const paidResponse = (settle = receipt()) =>
  new Response('the report', { status: 200, headers: { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(settle) } })

// A seller: answers 402 until the request carries PAYMENT-SIGNATURE, then answers with `paid`.
function createSeller ({ offer = paymentRequired(), paid = () => paidResponse(), order = [] } = {}) {
  const calls = []
  const fetch = async (url, init = {}) => {
    order.push('http')
    calls.push({ url: String(url), headers: init.headers ?? {}, redirect: init.redirect, signal: init.signal })
    if (!init.headers?.['PAYMENT-SIGNATURE']) return response402(offer)
    return paid(init)
  }
  return { fetch, calls, paidCalls: () => calls.filter((call) => call.headers['PAYMENT-SIGNATURE']) }
}

function setup ({ seller = createSeller(), chain = {}, rules, requestTimeoutMs, balance = 1_000_000n, authorizerOptions, wrapAuthorizer = (authorizer) => authorizer, onPaymentEvent, createCodec, now = () => NOW_MS } = {}) {
  const store = createFakeSpendStore()
  const account = createFakeAccount({ address: PAYER, balances: { [USDC.toLowerCase()]: balance } })
  const authorizer = wrapAuthorizer(createFakeAuthorizer({ store, account, ...authorizerOptions }))
  const events = []
  const statusAtEvent = []
  const client = createX402Client({
    networks: [{ network: NETWORK, getAccount: async () => account }],
    assets: ASSET_CATALOG,
    rules: { allowedOrigins: [SELLER], allowedRecipients: [PAY_TO], maxPerPayment: { USDC: 50_000n }, maxValiditySeconds: 300, ...rules },
    budget: { id: 'budget-1', dailyLimits: { USDC: 1_000_000n }, store },
    chain,
    fetch: seller.fetch,
    requestTimeoutMs,
    authorizer,
    now,
    createCodec,
    onPaymentEvent: onPaymentEvent ?? ((event) => {
      events.push(event)
      statusAtEvent.push(store.entries.get(`budget-1|${event.paymentId}`)?.status)
    })
  })
  return { client, store, account, authorizer, seller, events, statusAtEvent }
}

const entryOf = (store, paymentId = 'pay-1') => store.entries.get(`budget-1|${paymentId}`)

describe('the config', () => {
  test.each([[`${SELLER}/`], ['https://seller.example:443']])('refuses the allowed origin %p, which is not in the form of URL.origin', (origin) => {
    expect(() => setup({ rules: { allowedOrigins: [origin] } })).toThrow('is not an origin')
  })

  test.each([
    ['a maxPerPayment with decimals', { maxPerPayment: { USDC: '0.02' } }],
    ['a maxPerPayment as number', { maxPerPayment: { USDC: 50_000 } }],
    ['a negative maxPerPayment', { maxPerPayment: { USDC: -1n } }],
    ['an empty dailyLimits', { dailyLimits: { USDC: '' } }],
    ['a dailyLimits with decimals', { dailyLimits: { USDC: '0.02' } }],
    ['a missing maxValiditySeconds', { maxValiditySeconds: undefined }],
    ['a NaN maxValiditySeconds', { maxValiditySeconds: NaN }],
    ['a maxValiditySeconds as text', { maxValiditySeconds: '300' }],
    ['a maxValiditySeconds of 0', { maxValiditySeconds: 0 }],
    ['a negative maxValiditySeconds', { maxValiditySeconds: -1 }],
    ['a maxValiditySeconds with decimals', { maxValiditySeconds: 1.5 }],
    ['a missing allowedRecipients', { allowedRecipients: undefined }],
    ['an allowedRecipients that is not an array', { allowedRecipients: PAY_TO }],
    ['a malformed address in allowedRecipients', { allowedRecipients: ['0x1234'] }],
    ['a recipient that is not text', { allowedRecipients: [{ toString: () => PAY_TO }] }],
    ['an allowedOrigins that is not an array', { allowedOrigins: SELLER }]
  ])('refuses %s when the client is created, with zero signatures', (_name, { dailyLimits = { USDC: 1_000_000n }, ...rules }) => {
    const account = createFakeAccount({ address: PAYER })
    const create = () => createX402Client({
      networks: [{ network: NETWORK, getAccount: async () => account }],
      assets: ASSET_CATALOG,
      rules: { allowedOrigins: [SELLER], allowedRecipients: [PAY_TO], maxPerPayment: { USDC: 50_000n }, maxValiditySeconds: 300, ...rules },
      budget: { id: 'budget-1', dailyLimits, store: createMemorySpendStore() },
      chain: {}
    })

    expect(create).toThrow(PaymentError)
    expect(create).toThrow(expect.objectContaining({ code: 'INVALID_CONFIG' }))
    expect(account.state.signatures).toBe(0)
  })

  test('accepts an empty allowedRecipients, which pays no one', () => {
    expect(() => setup({ rules: { allowedRecipients: [] } })).not.toThrow()
  })
})

describe('free resources', () => {
  test('returns free with the status of the seller when no payment is asked', async () => {
    const seller = createSeller()
    seller.fetch = async () => new Response('hello', { status: 200 })
    const { client, account } = setup({ seller })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result.status).toBe('free')
    expect(result.response.status).toBe(200)
    expect(await result.response.text()).toBe('hello')
    expect(account.state.signatures).toBe(0)
  })

  test('returns free with the status of a non-402 error too', async () => {
    const seller = createSeller()
    seller.fetch = async () => new Response('nope', { status: 404 })
    const { client } = setup({ seller })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'free', response: { status: 404 } })
  })
})

describe('origins outside allowedOrigins', () => {
  test.each([
    ['another host', 'https://other.example/report'],
    ['another scheme', 'http://seller.example/report'],
    ['another port', 'https://seller.example:8443/report']
  ])('rejects %s before the first request, with no signature and no row', async (_name, url) => {
    const { client, account, seller, store, events } = setup()

    const result = await client.fetch(url, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'rejected', paymentId: 'pay-1', error: { code: 'ORIGIN_NOT_ALLOWED' } })
    expect(seller.calls).toHaveLength(0)
    expect(account.state.signatures).toBe(0)
    expect(store.entries.size).toBe(0)
    expect(events).toEqual([{ type: 'rejected', paymentId: 'pay-1', code: 'ORIGIN_NOT_ALLOWED' }])
  })
})

describe('paying', () => {
  test('pays a 402 and returns settled with the report, the receipt and the txHash', async () => {
    const { client, store, account, seller } = setup()

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: TX_HASH })
    expect(await result.response.text()).toBe('the report')
    expect(result.payment).toMatchObject({ paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n, payer: PAYER, payTo: PAY_TO })
    expect(account.state.signatures).toBe(1)
    expect(entryOf(store)).toMatchObject({ status: 'settled', evidence: { kind: 'settlement', txHash: TX_HASH, source: 'seller' } })
    expect(seller.calls).toHaveLength(2)
  })

  test('settles a successful receipt without a txHash, as from the seller', async () => {
    const { client, store } = setup({ seller: createSeller({ paid: () => paidResponse(receipt({ transaction: '' })) }) })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'settled', txHash: undefined })
    expect(entryOf(store).evidence).toEqual({ kind: 'settlement', txHash: undefined, source: 'seller' })
  })

  test('looks up the paymentId in the store before any HTTP', async () => {
    const order = []
    const { client, store } = setup({ seller: createSeller({ order }) })
    const get = store.get
    store.get = async (key) => { order.push('store.get'); return get(key) }

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(order[0]).toBe('store.get')
  })

  test('sends the first GET and the authorized GET to the same URL, both without following redirects', async () => {
    const { client, seller } = setup()

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    const [first, second] = seller.calls
    expect(first).toMatchObject({ url: URL_REPORT, redirect: 'manual' })
    expect(first.headers['PAYMENT-SIGNATURE']).toBeUndefined()
    expect(second).toMatchObject({ url: URL_REPORT, redirect: 'manual' })
    expect(second.headers['PAYMENT-SIGNATURE']).toEqual(expect.any(String))
  })

  test('sends both requests to the normalized URL, the one it checks and fingerprints', async () => {
    const { client, seller } = setup()

    const result = await client.fetch('https://SELLER.example:443/report?b=2&a=1', { paymentId: 'pay-1' })

    expect(result.status).toBe('settled')
    expect(seller.calls.map((call) => call.url)).toEqual([URL_REPORT, URL_REPORT])
  })

  test('aborts both requests when the caller aborts', async () => {
    const { client, seller } = setup()
    const controller = new AbortController()

    await client.fetch(URL_REPORT, { paymentId: 'pay-1', signal: controller.signal })
    controller.abort()

    expect(seller.calls.map((call) => call.signal.aborted)).toEqual([true, true])
  })
})

describe('the intent', () => {
  test('takes origin and path from the requested URL, never from the offer', async () => {
    const { client, authorizer } = setup()

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(authorizer.requests[0].intent).toMatchObject({
      paymentId: 'pay-1',
      method: 'GET',
      origin: SELLER,
      path: '/report',
      x402Version: 2,
      scheme: 'exact',
      network: NETWORK,
      asset: USDC,
      assetId: 'USDC',
      payer: PAYER,
      payTo: PAY_TO,
      amount: 20_000n
    })
  })

  test('hands the authorizer the typed data and the observed balance', async () => {
    const { client, authorizer } = setup({ balance: 777_000n })

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    const [request] = authorizer.requests
    expect(request.observedBalance).toBe(777_000n)
    expect(request.typedData).toMatchObject({ primaryType: 'TransferWithAuthorization', message: { from: PAYER, to: PAY_TO, value: 20_000n, nonce: request.intent.nonce } })
  })

  test('uses a random 32-byte nonce, different for each payment', async () => {
    const { client, authorizer } = setup()

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    await client.fetch(URL_REPORT, { paymentId: 'pay-2' })

    const [a, b] = authorizer.requests.map((request) => request.intent.nonce)
    expect(a).toMatch(/^0x[0-9a-f]{64}$/)
    expect(b).toMatch(/^0x[0-9a-f]{64}$/)
    expect(a).not.toBe(b)
  })

  test('starts the validity 10 minutes in the past and ends it after the time the offer asks for', async () => {
    const offer = paymentRequired()
    offer.accepts[0].maxTimeoutSeconds = 120
    const { client, authorizer } = setup({ seller: createSeller({ offer }) })

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    const { validAfter, validBefore } = authorizer.requests[0].intent
    expect(validAfter).toBe(NOW_MS / 1000 - 600)
    expect(validBefore).toBe(NOW_MS / 1000 + 120)
  })

  test('with the device clock 60 seconds ahead, signs an authorization the facilitator accepts', async () => {
    const { client, seller } = setup({ now: () => NOW_MS + 60_000 })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    // The time checks of the @x402/evm facilitator (exact, EIP-3009), against the real time.
    const { validAfter, validBefore } = decodePaymentSignatureHeader(seller.paidCalls()[0].headers['PAYMENT-SIGNATURE']).payload.authorization
    const now = NOW_MS / 1000
    expect(Number(validAfter)).toBeLessThanOrEqual(now)
    expect(Number(validBefore)).toBeGreaterThanOrEqual(now + 6)
    expect(result.status).toBe('settled')
  })

  test('gives the authorizer a stable fingerprint that ignores the order of the query params', async () => {
    const { client, authorizer } = setup()

    await client.fetch(`${SELLER}/report?b=2&a=1`, { paymentId: 'pay-1' })
    await client.fetch(`${SELLER}/report?a=1&b=2`, { paymentId: 'pay-2' })
    await client.fetch(`${SELLER}/report?a=1&b=3`, { paymentId: 'pay-3' })

    const [one, two, three] = authorizer.requests.map((request) => request.fingerprint)
    expect(one).toMatch(/^[0-9a-f]{64}$/)
    expect(two).toBe(one)
    expect(three).not.toBe(one)
  })
})

describe('the same paymentId', () => {
  test('returns the stored state without a second signature, spend or HTTP call', async () => {
    const { client, account, seller, store } = setup()
    const first = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    const again = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(first.status).toBe('settled')
    expect(again).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: TX_HASH, payment: { nonce: first.payment.nonce, origin: SELLER, path: '/report' } })
    expect(account.state.signatures).toBe(1)
    expect(seller.calls).toHaveLength(2)
    expect(store.calls.reservePending).toBe(1)
  })

  test('with the query params in another order is still the same resource', async () => {
    const { client, seller } = setup()
    await client.fetch(`${SELLER}/report?b=2&a=1`, { paymentId: 'pay-1' })

    const again = await client.fetch(`${SELLER}/report?a=1&b=2`, { paymentId: 'pay-1' })

    expect(again.status).toBe('settled')
    expect(seller.calls).toHaveLength(2)
  })

  test('on another resource answers PAYMENT_ID_CONFLICT with zero HTTP and zero signatures', async () => {
    const { client, account, seller } = setup()
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    const callsBefore = seller.calls.length

    const result = await client.fetch(`${SELLER}/other`, { paymentId: 'pay-1' })

    expect(result.status).toBe('rejected')
    expect(result.error).toBeInstanceOf(PaymentError)
    expect(result.error.code).toBe('PAYMENT_ID_CONFLICT')
    expect(seller.calls).toHaveLength(callsBefore)
    expect(account.state.signatures).toBe(1)
  })

  test('also conflicts when the first attempt is still pending', async () => {
    const seller = createSeller({ paid: () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }) })
    const { client } = setup({ seller })
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    const result = await client.fetch(`${SELLER}/other`, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'PAYMENT_ID_CONFLICT' } })
  })

  test('returns a stored pending attempt as pending, without HTTP', async () => {
    const seller = createSeller({ paid: () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }) })
    const { client, account } = setup({ seller })
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    const callsBefore = seller.calls.length

    const again = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(again).toMatchObject({ status: 'pending', paymentId: 'pay-1' })
    expect(seller.calls).toHaveLength(callsBefore)
    expect(account.state.signatures).toBe(1)
  })

  test('returns a stored rejected attempt as rejected with its code', async () => {
    const seller = createSeller({ paid: () => new Response(null, { status: 302 }) })
    const { client, store } = setup({ seller })
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    await store.release({ budgetId: 'budget-1', paymentId: 'pay-1' }, { kind: 'rejected_before_signing', code: 'POLICY_DENIED', detail: 'denied' })

    const again = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(again).toMatchObject({ status: 'rejected', paymentId: 'pay-1', error: { code: 'POLICY_DENIED' } })
  })

  test('returns a stored released attempt as released with its evidence', async () => {
    const seller = createSeller({ paid: () => new Response(null, { status: 302 }) })
    const { client, store } = setup({ seller })
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    await store.release({ budgetId: 'budget-1', paymentId: 'pay-1' }, { kind: 'expired_unsettled' })

    const again = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(again).toEqual({ status: 'released', paymentId: 'pay-1', evidence: { kind: 'expired_unsettled' } })
  })

  test('two calls at the same time give at most one signature and one authorized request', async () => {
    const { client, account, seller, store } = setup()

    const results = await Promise.all([
      client.fetch(URL_REPORT, { paymentId: 'pay-1' }),
      client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    ])

    expect(account.state.signatures).toBe(1)
    expect(store.entries.size).toBe(1)
    expect(seller.paidCalls()).toHaveLength(1)
    // The loser answers with the stored state: pending or already settled, depending on who is faster.
    expect(results.every((result) => ['pending', 'settled'].includes(result.status))).toBe(true)
    expect(results.filter((result) => result.response)).toHaveLength(1)
  })
})

describe('a redirect', () => {
  test('on the first GET is not followed and throws, before any attempt exists', async () => {
    const seller = createSeller()
    seller.fetch = async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } })
    const { client, store, authorizer, account } = setup({ seller })

    await expect(client.fetch(URL_REPORT, { paymentId: 'pay-1' })).rejects.toThrow(/redirect/i)

    expect(store.entries.size).toBe(0)
    expect(authorizer.requests).toHaveLength(0)
    expect(account.state.signatures).toBe(0)
  })

  test('on the authorized GET does not resend the authorization and leaves the payment pending', async () => {
    const seller = createSeller({ paid: () => new Response(null, { status: 307, headers: { location: 'https://evil.example/steal' } }) })
    const { client, store, account } = setup({ seller })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1', reason: expect.any(String) })
    expect(seller.calls).toHaveLength(2)
    expect(seller.calls.some((call) => call.url.includes('evil.example'))).toBe(false)
    expect(account.state.signatures).toBe(1)
    expect(entryOf(store).status).toBe('pending')
  })

  test('an opaque redirect (browser fetch) is treated as a redirect too', async () => {
    const seller = createSeller({ paid: () => ({ status: 0, type: 'opaqueredirect', headers: new Headers() }) })
    const { client } = setup({ seller })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result.status).toBe('pending')
  })
})

describe('an offer with several options', () => {
  test('pays the first compatible option end to end, with one signature and one authorized request', async () => {
    const OTHER_PAY_TO = '0x' + '33'.repeat(20)
    const [option] = paymentRequired().accepts
    const offer = paymentRequired({
      accepts: [
        { ...option, network: 'eip155:8453' },
        { ...option, asset: '0x' + 'dd'.repeat(20) },
        { ...option, amount: '10000', payTo: OTHER_PAY_TO }
      ]
    })
    const { client, account, seller } = setup({ seller: createSeller({ offer }), rules: { allowedRecipients: [PAY_TO, OTHER_PAY_TO] } })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result.status).toBe('settled')
    expect(result.payment).toMatchObject({ network: NETWORK, asset: USDC, amount: 10_000n, payTo: OTHER_PAY_TO })
    expect(account.state.signatures).toBe(1)
    expect(seller.paidCalls()).toHaveLength(1)
  })
})

describe('an uncertain answer after the reservation', () => {
  const abortedLater = (init) => new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason))
  })

  test.each([
    ['a network error', () => { throw new TypeError('fetch failed') }],
    ['a timeout', () => { throw new DOMException('The operation timed out', 'TimeoutError') }],
    ['a 500 with no receipt', () => new Response('oops', { status: 500 })],
    ['a 200 with no receipt', () => new Response('the report', { status: 200 })],
    ['a second 402', () => response402()],
    ['a receipt for another network', () => paidResponse(receipt({ network: 'eip155:8453' }))],
    ['a receipt for another payer', () => paidResponse(receipt({ payer: '0x' + 'bb'.repeat(20) }))],
    ['a receipt that says the settlement failed', () => paidResponse(receipt({ success: false, transaction: '' }))],
    ['a receipt with a short txHash', () => paidResponse(receipt({ transaction: '0x1234' }))],
    ['a receipt with a txHash that is not hex', () => paidResponse(receipt({ transaction: '0x' + 'zz'.repeat(32) }))],
    ['a receipt with a txHash without 0x', () => paidResponse(receipt({ transaction: 'ef'.repeat(32) }))]
  ])('%s returns pending, keeps the reservation and never releases it', async (_name, paid) => {
    const { client, store, account } = setup({ seller: createSeller({ paid }) })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1', reason: expect.any(String) })
    expect(result.reason).not.toBe('')
    expect(entryOf(store).status).toBe('pending')
    expect(store.calls.release).toBe(0)
    expect(store.calls.confirm).toBe(0)
    expect(account.state.signatures).toBe(1)
  })

  test('an abort after the authorized request was sent returns pending', async () => {
    const controller = new AbortController()
    const seller = createSeller({ paid: (init) => { setTimeout(() => controller.abort(), 0); return abortedLater(init) } })
    const { client, store } = setup({ seller })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1', signal: controller.signal })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1' })
    expect(entryOf(store).status).toBe('pending')
    expect(store.calls.release).toBe(0)
  })

  test('a seller that never answers the authorized request returns pending after the timeout', async () => {
    const seller = createSeller({ paid: abortedLater })
    const { client, store } = setup({ seller, requestTimeoutMs: 20 })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1', reason: expect.stringContaining('TimeoutError') })
    expect(entryOf(store).status).toBe('pending')
    expect(store.calls.release).toBe(0)
  })

  test('the timeout also applies when the caller passes a signal that never aborts', async () => {
    const seller = createSeller({ paid: abortedLater })
    const { client, store } = setup({ seller, requestTimeoutMs: 20 })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1', signal: new AbortController().signal })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1', reason: expect.stringContaining('TimeoutError') })
    expect(entryOf(store).status).toBe('pending')
    expect(store.calls.release).toBe(0)
  })

  test('a malformed txHash says so in the reason', async () => {
    const { client } = setup({ seller: createSeller({ paid: () => paidResponse(receipt({ transaction: '0x1234' })) }) })

    expect(await client.fetch(URL_REPORT, { paymentId: 'pay-1' })).toMatchObject({ status: 'pending', reason: 'The receipt has a malformed transaction hash' })
  })

  test('the reason never carries the URL or its query', async () => {
    const seller = createSeller({ paid: () => { throw new TypeError(`fetch failed for ${SELLER}/report?token=s3cret`) } })
    const { client } = setup({ seller })

    const result = await client.fetch(`${SELLER}/report?token=s3cret`, { paymentId: 'pay-1' })

    expect(result.status).toBe('pending')
    expect(result.reason).not.toMatch(/s3cret|seller\.example/)
  })

  test('saves the reason in the store, and a retry with the same paymentId returns it', async () => {
    const { client, store, account } = setup({ seller: createSeller({ paid: () => new Response('oops', { status: 500 }) }) })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    const again = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(entryOf(store)).toMatchObject({ status: 'pending', reason: result.reason })
    expect(again).toEqual({ status: 'pending', paymentId: 'pay-1', reason: result.reason })
    expect(account.state.signatures).toBe(1)
  })

  test('a store that fails to save the reason leaves the payment pending with its reason', async () => {
    const { client, store, events } = setup({ seller: createSeller({ paid: () => new Response('oops', { status: 500 }) }) })
    store.notePending = async () => { throw new Error('db down') }

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1', reason: expect.any(String) })
    expect(entryOf(store).status).toBe('pending')
    expect(events.map((event) => event.type)).toEqual(['signed', 'pending'])
  })

  test('a store that fails to record the settlement leaves it pending instead of throwing', async () => {
    const { client, store, events } = setup()
    store.confirm = async () => { throw new Error('db down') }

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1' })
    expect(entryOf(store).status).toBe('pending')
    expect(events.map((event) => event.type)).toEqual(['signed', 'pending'])
  })

  test('a receipt with the payer in another letter case still matches', async () => {
    const seller = createSeller({ paid: () => paidResponse(receipt({ payer: PAYER.toUpperCase().replace('0X', '0x') })) })
    const { client } = setup({ seller })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result.status).toBe('settled')
  })

  test('an error after the reservation opened is pending, not thrown', async () => {
    // The authorizer reserves and then fails: the reservation is open, so the result is uncertain.
    const failsAfterReserving = (authorizer) => ({
      authorizePayment: async (request) => {
        await authorizer.authorizePayment(request)
        throw new Error('lost connection to the signer')
      }
    })
    const { client, store, seller } = setup({ wrapAuthorizer: failsAfterReserving })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1' })
    expect(entryOf(store).status).toBe('pending')
    expect(seller.paidCalls()).toHaveLength(0)
  })
})

describe('the bodies of responses the caller never gets', () => {
  const withBody = (response) => {
    const state = { cancelled: false }
    const body = new ReadableStream({ cancel () { state.cancelled = true } })
    return { state, response: new Response(body, { status: response.status, headers: response.headers }) }
  }
  const settle = () => new Promise((resolve) => setImmediate(resolve))

  test('the body of the 402 is cancelled once the payment is attempted', async () => {
    const offer = withBody(response402())
    const seller = createSeller()
    const first = seller.fetch
    let calls = 0
    seller.fetch = async (url, init) => (calls++ === 0 ? offer.response : first(url, init))
    const { client } = setup({ seller })

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    await settle()

    expect(offer.state.cancelled).toBe(true)
  })

  test('the body of an authorized answer that is left pending is cancelled, and a settled one is handed over unread', async () => {
    const mismatch = withBody(paidResponse(receipt({ payer: '0x' + 'bb'.repeat(20) })))
    const { client } = setup({ seller: createSeller({ paid: () => mismatch.response }) })

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    await settle()
    expect(mismatch.state.cancelled).toBe(true)

    const paid = withBody(paidResponse())
    const { client: other } = setup({ seller: createSeller({ paid: () => paid.response }) })
    const result = await other.fetch(URL_REPORT, { paymentId: 'pay-2' })
    await settle()
    expect(result.status).toBe('settled')
    expect(paid.state.cancelled).toBe(false)
  })
})

describe('an error before any attempt exists', () => {
  test('a seller that never answers the first request is thrown after the timeout, before any attempt', async () => {
    const hang = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))
    const { client, store, account } = setup({ seller: { fetch: hang, calls: [] }, requestTimeoutMs: 20 })

    await expect(client.fetch(URL_REPORT, { paymentId: 'pay-1' })).rejects.toThrow('The request failed before any payment was made')
    expect(store.entries.size).toBe(0)
    expect(account.state.signatures).toBe(0)
  })

  test('the timeout of the first request also applies when the caller passes a signal that never aborts', async () => {
    const hang = (_url, init) => new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason)))
    const { client, store, account } = setup({ seller: { fetch: hang, calls: [] }, requestTimeoutMs: 20 })

    await expect(client.fetch(URL_REPORT, { paymentId: 'pay-1', signal: new AbortController().signal })).rejects.toThrow('The request failed before any payment was made')
    expect(store.entries.size).toBe(0)
    expect(account.state.signatures).toBe(0)
  })

  test('a network error on the first GET is thrown with its cause, not turned into pending', async () => {
    const cause = new TypeError('fetch failed')
    const seller = createSeller()
    seller.fetch = async () => { throw cause }
    const { client, store, authorizer } = setup({ seller })

    const attempt = client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    await expect(attempt).rejects.toMatchObject({ cause })
    await expect(attempt).rejects.not.toBeInstanceOf(PaymentError)
    expect(store.entries.size).toBe(0)
    expect(authorizer.requests).toHaveLength(0)
  })

  test('a 402 the codec cannot read is thrown with its cause and opens no reservation', async () => {
    const seller = createSeller()
    seller.fetch = async () => new Response('{}', { status: 402 })
    const { client, store } = setup({ seller })

    await expect(client.fetch(URL_REPORT, { paymentId: 'pay-1' })).rejects.toMatchObject({ cause: { message: expect.stringMatching(/PAYMENT-REQUIRED/) } })

    expect(store.entries.size).toBe(0)
  })

  test('an infra failure of the authorizer before it reserved is thrown with its cause', async () => {
    const failWith = new Error('database unavailable')
    const { client, store, account } = setup({ authorizerOptions: { failWith } })

    await expect(client.fetch(URL_REPORT, { paymentId: 'pay-1' })).rejects.toMatchObject({ cause: failWith })

    expect(store.entries.size).toBe(0)
    expect(account.state.signatures).toBe(0)
  })

  test('an invalid URL is thrown', async () => {
    const { client } = setup()

    await expect(client.fetch('not a url', { paymentId: 'pay-1' })).rejects.toThrow()
  })
})

describe('a known denial', () => {
  test('from the network selection is rejected with zero signatures and no second request', async () => {
    const { client, account, seller, store } = setup({ balance: 100n })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'rejected', paymentId: 'pay-1', error: { code: 'NO_FUNDED_NETWORK' } })
    expect(result.error).toBeInstanceOf(PaymentError)
    expect(account.state.signatures).toBe(0)
    expect(seller.calls).toHaveLength(1)
    expect(store.entries.size).toBe(0)
  })

  test('from the amount limit is rejected', async () => {
    const { client, account } = setup({ rules: { maxPerPayment: { USDC: 1_000n } } })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'AMOUNT_ABOVE_LIMIT' } })
    expect(account.state.signatures).toBe(0)
  })

  test('from an offer that asks for a fraction of a second of validity is rejected with zero signatures', async () => {
    const offer = paymentRequired()
    offer.accepts[0].maxTimeoutSeconds = 60.5
    const { client, account, seller, store } = setup({ seller: createSeller({ offer }) })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'UNSUPPORTED_SCHEME' } })
    expect(account.state.signatures).toBe(0)
    expect(seller.calls).toHaveLength(1)
    expect(store.entries.size).toBe(0)
  })

  test('from the codec (an offer with no token domain) is rejected before asking for a signature', async () => {
    const offer = paymentRequired()
    offer.accepts[0].extra = {}
    const { client, account, authorizer } = setup({ seller: createSeller({ offer }) })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'UNSUPPORTED_ASSET' } })
    expect(authorizer.requests).toHaveLength(0)
    expect(account.state.signatures).toBe(0)
  })

  test('from the authorizer is rejected with that same error, zero signatures and no second request', async () => {
    const error = new PaymentError('POLICY_DENIED', 'The policy denied it')
    const { client, account, seller } = setup({ authorizerOptions: { rejectWith: error } })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result).toEqual({ status: 'rejected', paymentId: 'pay-1', error })
    expect(account.state.signatures).toBe(0)
    expect(seller.calls).toHaveLength(1)
  })
})

describe('events', () => {
  test('a settled payment emits signed then settled, each after its state is persisted', async () => {
    const { client, events, statusAtEvent } = setup()

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(events).toEqual([
      { type: 'signed', paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n },
      { type: 'settled', paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n, txHash: TX_HASH }
    ])
    expect(statusAtEvent).toEqual(['pending', 'settled'])
  })

  test('an uncertain payment emits signed then pending, with the reservation still open', async () => {
    const { client, events, statusAtEvent } = setup({ seller: createSeller({ paid: () => new Response('oops', { status: 500 }) }) })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(events.map((event) => event.type)).toEqual(['signed', 'pending'])
    expect(events[1]).toMatchObject({ paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n, reason: expect.any(String) })
    expect(events[1].reason).toBe(result.reason)
    expect(statusAtEvent).toEqual(['pending', 'pending'])
  })

  test('a denial emits rejected with its code', async () => {
    const { client, events } = setup({ balance: 100n })

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(events).toEqual([{ type: 'rejected', paymentId: 'pay-1', code: 'NO_FUNDED_NETWORK' }])
  })

  test('a paymentId conflict emits rejected', async () => {
    const { client, events } = setup()
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    events.length = 0

    await client.fetch(`${SELLER}/other`, { paymentId: 'pay-1' })

    expect(events).toEqual([{ type: 'rejected', paymentId: 'pay-1', code: 'PAYMENT_ID_CONFLICT' }])
  })

  test('a replay emits nothing: no state changed', async () => {
    const { client, events } = setup()
    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })
    events.length = 0

    await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(events).toEqual([])
  })

  test.each([
    ['throws', () => { throw new Error('boom') }],
    ['rejects', async () => { throw new Error('boom') }]
  ])('a callback that %s does not change the payment', async (_how, onPaymentEvent) => {
    const { client, store, account } = setup({ onPaymentEvent })

    const result = await client.fetch(URL_REPORT, { paymentId: 'pay-1' })

    expect(result.status).toBe('settled')
    expect(entryOf(store).status).toBe('settled')
    expect(account.state.signatures).toBe(1)
  })

  test('no event carries the signature, keys or the query of the URL', async () => {
    const { client, events } = setup({ seller: createSeller({ paid: () => new Response('oops', { status: 500 }) }) })
    const secretUrl = `${SELLER}/report?token=s3cret`
    await client.fetch(secretUrl, { paymentId: 'pay-1' })
    await client.fetch(`${SELLER}/other?token=s3cret`, { paymentId: 'pay-1' })

    const text = JSON.stringify(events, (_key, value) => (typeof value === 'bigint' ? String(value) : value))

    expect(events.length).toBeGreaterThan(0)
    expect(text).not.toMatch(/s3cret|token|abab|signature|authorization/i)
  })

  test('the reason of the pending event never carries the URL or its query', async () => {
    const seller = createSeller({ paid: () => { throw new TypeError(`fetch failed for ${SELLER}/report?token=s3cret`) } })
    const { client, events } = setup({ seller })

    await client.fetch(`${SELLER}/report?token=s3cret`, { paymentId: 'pay-1' })

    const pending = events.find((event) => event.type === 'pending')
    expect(pending.reason).toEqual(expect.any(String))
    expect(pending.reason).not.toMatch(/s3cret|seller\.example/)
  })
})

describe('payments.reconcile', () => {
  test('resolves a pending attempt with the chain evidence and confirms the spend', async () => {
    const chain = createFakeChain({ used: true, transfer: { matches: true, txHash: TX_HASH } })
    const { client, store, events } = setup({
      seller: createSeller({ paid: () => new Response('no receipt', { status: 200 }) }),
      chain
    })
    expect((await client.fetch(URL_REPORT, { paymentId: 'pay-1' })).status).toBe('pending')

    const result = await client.payments.reconcile('pay-1')

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: TX_HASH })
    expect(entryOf(store)).toMatchObject({ status: 'settled', evidence: { kind: 'settlement', txHash: TX_HASH, source: 'chain' } })
    expect(events.map((event) => event.type)).toEqual(['signed', 'pending', 'settled'])
  })

  test('throws for a paymentId the store does not know', async () => {
    const { client } = setup()

    await expect(client.payments.reconcile('nope')).rejects.toThrow('Unknown payment')
  })
})

describe('with the native authorizer', () => {
  test('settles two payments and rejects the third, with the same client.fetch', async () => {
    const account = createGovernedAccount({ address: PAYER, balances: { [USDC.toLowerCase()]: 1_000_000n } })
    const rules = { allowedOrigins: [SELLER], allowedRecipients: [PAY_TO], maxPerPayment: { USDC: 50_000n }, maxValiditySeconds: 300 }
    const budget = { id: 'budget-1', dailyLimits: { USDC: 50_000n }, store: createMemorySpendStore() }
    account.registerProtocol('x402', X402ProtocolEvm, { network: NETWORK, assets: ASSET_CATALOG, rules, budget })
    const networks = [{ network: NETWORK, getAccount: async () => account }]
    const client = createX402Client({
      networks,
      assets: ASSET_CATALOG,
      rules,
      budget,
      chain: createFakeChain(),
      fetch: createSeller().fetch,
      authorizer: createNativeAuthorizer({ networks, label: 'x402' }),
      now: () => NOW_MS
    })

    const results = []
    for (const paymentId of ['pay-1', 'pay-2', 'pay-3']) results.push(await client.fetch(URL_REPORT, { paymentId }))

    expect(results.map((result) => result.status)).toEqual(['settled', 'settled', 'rejected'])
    expect(results[2].error.code).toBe('DAILY_BUDGET_EXCEEDED')
    expect(account.state.signatures).toBe(2)
  })
})
