import { recoverTypedDataAddress } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { authorizationTypes } from '@x402/evm'
import { validatePaymentPayload } from '@x402/core/schemas'
import { decodePaymentSignatureHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader } from '@x402/core/http'

import { createX402Codec } from '../src/client/x402-codec.js'
import { PaymentError } from '../src/errors.js'

const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const PAY_TO = '0x209693Bc6afc0C5328bA36FaF03C514EF312287C'
const NETWORK = 'eip155:84532'
const account = privateKeyToAccount(generatePrivateKey())

// A 402 like the one a v2 seller sends: the offer travels base64 in PAYMENT-REQUIRED.
const paymentRequired = (overrides = {}) => ({
  x402Version: 2,
  resource: { url: 'https://seller.example/report' },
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

const intentFor = (option, overrides = {}) => ({
  paymentId: 'pay-1',
  method: 'GET',
  origin: 'https://seller.example',
  path: '/report',
  x402Version: 2,
  scheme: option.scheme,
  network: option.network,
  asset: option.asset,
  assetId: 'USDC',
  payer: account.address,
  payTo: option.payTo,
  amount: option.amount,
  validAfter: 1_700_000_000,
  validBefore: 1_700_000_300,
  nonce: '0x' + '11'.repeat(32),
  ...overrides
})

const firstOption = async (codec = createX402Codec()) => (await codec.readOffer(response402())).accepts[0]

describe('readOffer', () => {
  test('normalizes a v2 402 into an offer with bigint amounts and the untouched option', async () => {
    const offer = await createX402Codec().readOffer(response402())

    expect(offer.x402Version).toBe(2)
    expect(offer.accepts).toEqual([{
      scheme: 'exact',
      network: NETWORK,
      asset: USDC,
      amount: 20_000n,
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      raw: paymentRequired().accepts[0]
    }])
  })

  test('fails when the response is not a 402', async () => {
    await expect(createX402Codec().readOffer(new Response('ok', { status: 200 }))).rejects.toThrow(/402/)
  })

  test('fails when the 402 has no PAYMENT-REQUIRED header', async () => {
    await expect(createX402Codec().readOffer(new Response('{}', { status: 402 }))).rejects.toThrow(/PAYMENT-REQUIRED/)
  })

  test('fails on an x402 version other than 2', async () => {
    await expect(createX402Codec().readOffer(response402(paymentRequired({ x402Version: 1 })))).rejects.toThrow(/version/i)
  })

  test('fails when an amount is not a whole number', async () => {
    const body = paymentRequired()
    body.accepts[0].amount = '0.02'

    await expect(createX402Codec().readOffer(response402(body))).rejects.toThrow(/amount/i)
  })
})

describe('buildPayment', () => {
  test('asks sign for the EIP-3009 typed data of the intent, and only for that', async () => {
    const codec = createX402Codec()
    const option = await firstOption(codec)
    const intent = intentFor(option)
    const asked = []

    await codec.buildPayment({ option, intent, sign: async (typedData) => { asked.push(typedData); return '0x' + 'ab'.repeat(65) } })

    expect(asked).toHaveLength(1)
    expect(asked[0]).toEqual({
      domain: { name: 'USDC', version: '2', chainId: 84532, verifyingContract: USDC },
      types: authorizationTypes,
      primaryType: 'TransferWithAuthorization',
      message: {
        from: account.address,
        to: PAY_TO,
        value: 20_000n,
        validAfter: 1_700_000_000n,
        validBefore: 1_700_000_300n,
        nonce: intent.nonce
      }
    })
  })

  test('returns the PAYMENT-SIGNATURE header with the signature that sign returned', async () => {
    const codec = createX402Codec()
    const option = await firstOption(codec)
    const intent = intentFor(option)
    let typedData
    const sign = async (td) => { typedData = td; return account.signTypedData(td) }

    const headers = await codec.buildPayment({ option, intent, sign })

    const decoded = decodePaymentSignatureHeader(headers['PAYMENT-SIGNATURE'])
    expect(() => validatePaymentPayload(decoded)).not.toThrow()
    expect(decoded.x402Version).toBe(2)
    expect(decoded.accepted).toEqual(option.raw)
    expect(decoded.payload.authorization).toEqual({
      from: account.address,
      to: PAY_TO,
      value: '20000',
      validAfter: '1700000000',
      validBefore: '1700000300',
      nonce: intent.nonce
    })
    expect(await recoverTypedDataAddress({ ...typedData, signature: decoded.payload.signature })).toBe(account.address)
  })

  test.each([
    ['network', { network: 'eip155:8453' }],
    ['asset', { asset: '0x' + '22'.repeat(20) }],
    ['recipient', { payTo: '0x' + '33'.repeat(20) }],
    ['amount', { amount: 20_001n }],
    ['scheme', { scheme: 'upto' }],
    ['x402 version', { x402Version: 1 }]
  ])('rejects an intent whose %s differs from the option, without asking for a signature', async (_field, change) => {
    const codec = createX402Codec()
    const option = await firstOption(codec)
    let signatures = 0

    const attempt = codec.buildPayment({ option, intent: intentFor(option, change), sign: async () => { signatures++; return '0x00' } })

    await expect(attempt).rejects.toMatchObject({ name: 'PaymentError', code: 'INTENT_MISMATCH' })
    expect(signatures).toBe(0)
  })

  test('compares addresses ignoring case', async () => {
    const codec = createX402Codec()
    const option = await firstOption(codec)
    const intent = intentFor(option, { asset: USDC.toLowerCase(), payTo: PAY_TO.toLowerCase() })

    await expect(codec.buildPayment({ option, intent, sign: async () => '0x' + 'ab'.repeat(65) })).resolves.toHaveProperty('PAYMENT-SIGNATURE')
  })

  test('rejects an offer without the EIP-712 domain of the token', async () => {
    const codec = createX402Codec()
    const body = paymentRequired()
    body.accepts[0].extra = {}
    const [option] = (await codec.readOffer(response402(body))).accepts

    const attempt = codec.buildPayment({ option, intent: intentFor(option), sign: async () => '0x00' })

    await expect(attempt).rejects.toMatchObject({ code: 'UNSUPPORTED_ASSET' })
  })

  test('rejects a network that is not EVM', async () => {
    const codec = createX402Codec()
    const body = paymentRequired()
    body.accepts[0].network = 'solana:devnet'
    const [option] = (await codec.readOffer(response402(body))).accepts

    const attempt = codec.buildPayment({ option, intent: intentFor(option), sign: async () => '0x00' })

    await expect(attempt).rejects.toBeInstanceOf(PaymentError)
  })

  test.each([[''], ['not-hex'], [undefined]])('fails when sign returns %p instead of a hex signature', async (bad) => {
    const codec = createX402Codec()
    const option = await firstOption(codec)

    await expect(codec.buildPayment({ option, intent: intentFor(option), sign: async () => bad })).rejects.toThrow(/signature/i)
  })

  test('two codecs working at the same time keep their own intent', async () => {
    const [a, b] = [createX402Codec(), createX402Codec()]
    const option = await firstOption(a)
    const intentA = intentFor(option, { paymentId: 'a', nonce: '0x' + 'aa'.repeat(32) })
    const intentB = intentFor(option, { paymentId: 'b', nonce: '0x' + 'bb'.repeat(32) })
    const slow = (ms) => async () => { await new Promise((resolve) => setTimeout(resolve, ms)); return '0x' + 'cd'.repeat(65) }

    const [headersA, headersB] = await Promise.all([
      a.buildPayment({ option, intent: intentA, sign: slow(30) }),
      b.buildPayment({ option, intent: intentB, sign: slow(0) })
    ])

    expect(decodePaymentSignatureHeader(headersA['PAYMENT-SIGNATURE']).payload.authorization.nonce).toBe(intentA.nonce)
    expect(decodePaymentSignatureHeader(headersB['PAYMENT-SIGNATURE']).payload.authorization.nonce).toBe(intentB.nonce)
  })
})

describe('readReceipt', () => {
  const settle = { success: true, transaction: '0x' + 'ef'.repeat(32), network: NETWORK, payer: account.address }
  const withReceipt = (receipt) => new Response('{}', { status: 200, headers: { 'PAYMENT-RESPONSE': encodePaymentResponseHeader(receipt) } })

  test('reads the settlement receipt', async () => {
    await expect(createX402Codec().readReceipt(withReceipt(settle))).resolves.toEqual({
      success: true,
      network: NETWORK,
      payer: account.address,
      txHash: settle.transaction
    })
  })

  test('has no txHash when the settlement failed', async () => {
    const failed = { ...settle, success: false, transaction: '', errorReason: 'insufficient_funds' }

    await expect(createX402Codec().readReceipt(withReceipt(failed))).resolves.toEqual({
      success: false,
      network: NETWORK,
      payer: account.address
    })
  })

  test('returns null when the receipt is missing', async () => {
    await expect(createX402Codec().readReceipt(new Response('{}', { status: 200 }))).resolves.toBeNull()
  })

  test('returns null when the receipt cannot be read', async () => {
    const broken = new Response('{}', { status: 200, headers: { 'PAYMENT-RESPONSE': 'not-base64-json' } })

    await expect(createX402Codec().readReceipt(broken)).resolves.toBeNull()
  })

  test('returns null when the receipt does not say who paid', async () => {
    const { payer, ...anonymous } = settle

    await expect(createX402Codec().readReceipt(withReceipt(anonymous))).resolves.toBeNull()
  })
})
