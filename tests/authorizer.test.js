import { createAuthorizer } from '../src/authorization/create-authorizer.js'
import { CLOCK_SKEW_SECONDS } from '../src/common.js'
import { createX402Codec } from '../src/client/x402-codec.js'
import { createMemorySpendStore } from '../src/budget/create-memory-spend-store.js'
import { ASSET_CATALOG } from '../src/networks/asset-catalog.js'
import { createFakeAccount } from './fakes/fake-account.js'

const NETWORK = 'eip155:84532'
const USDC = ASSET_CATALOG[0]
const ORIGIN = 'https://api.seller.test'
const PAY_TO = '0x' + '22'.repeat(20)
const NONCE = '0x' + '33'.repeat(32)
const VALID_AFTER = 1_796_400_000 // 2026-12-04 UTC
const KEY = { budgetId: 'b1', paymentId: 'p1' }

const intentOf = (account, overrides = {}) => ({
  paymentId: 'p1',
  method: 'GET',
  origin: ORIGIN,
  path: '/report',
  x402Version: 2,
  scheme: 'exact',
  network: NETWORK,
  asset: USDC.contract,
  assetId: 'USDC',
  payer: account.address,
  payTo: PAY_TO,
  amount: 20_000n,
  validAfter: VALID_AFTER,
  validBefore: VALID_AFTER + 300,
  nonce: NONCE,
  ...overrides
})

// Same shape the codec hands to `sign` (value, validAfter and validBefore as bigint).
const typedDataOf = (intent) => ({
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
})

function setup ({ accountOptions, rules = {}, dailyLimits = { USDC: 50_000n }, store = createMemorySpendStore() } = {}) {
  const account = createFakeAccount(accountOptions)
  const authorizer = createAuthorizer({
    networks: [{ network: NETWORK, getAccount: async () => account }],
    assets: ASSET_CATALOG,
    rules: {
      allowedOrigins: [ORIGIN],
      allowedRecipients: [PAY_TO],
      maxPerPayment: { USDC: 20_000n },
      maxValiditySeconds: 300,
      ...rules
    },
    budget: { id: 'b1', dailyLimits, store }
  })
  const address = '0x' + 'aa'.repeat(20)
  const request = (intentOverrides = {}, requestOverrides = {}) => {
    const intent = intentOf({ address }, intentOverrides)
    return { intent, fingerprint: 'fp-1', typedData: typedDataOf(intent), observedBalance: 1_000_000n, ...requestOverrides }
  }
  return { account, authorizer, store, request }
}

const expectNothingReservedOrSigned = async ({ store, account }) => {
  expect(await store.get(KEY)).toBeNull()
  expect(account.state.signCalls).toBe(0)
}

describe('createAuthorizer', () => {
  describe('rules (zero reservations, zero signatures)', () => {
    it.each([
      ['ORIGIN_NOT_ALLOWED', { origin: 'https://evil.test' }],
      ['ORIGIN_NOT_ALLOWED', { origin: 'https://api.seller.test:8443' }],
      ['ORIGIN_NOT_ALLOWED', { origin: 'http://api.seller.test' }],
      ['ORIGIN_NOT_ALLOWED', { origin: 'https://sub.api.seller.test' }],
      ['RECIPIENT_NOT_ALLOWED', { payTo: '0x' + '99'.repeat(20) }],
      ['AMOUNT_ABOVE_LIMIT', { amount: 20_001n }],
      ['UNSUPPORTED_ASSET', { asset: '0x' + 'dd'.repeat(20) }],
      ['UNSUPPORTED_SCHEME', { scheme: 'upto' }],
      ['AUTHORIZATION_TOO_LONG', { validBefore: VALID_AFTER + CLOCK_SKEW_SECONDS + 301 }]
    ])('returns %s', async (code, intentOverrides) => {
      const ctx = setup()
      const result = await ctx.authorizer.authorizePayment(ctx.request(intentOverrides))
      expect(result.status).toBe('rejected')
      expect(result.error.code).toBe(code)
      await expectNothingReservedOrSigned(ctx)
    })

    it('returns UNSUPPORTED_SCHEME for a network without a configured account', async () => {
      const ctx = setup()
      const result = await ctx.authorizer.authorizePayment(ctx.request({ network: 'eip155:1' }))
      expect(result.error.code).toBe('UNSUPPORTED_SCHEME')
      await expectNothingReservedOrSigned(ctx)
    })

    it('returns UNSUPPORTED_ASSET when the asset has no per-payment limit configured', async () => {
      const ctx = setup({ rules: { maxPerPayment: {} } })
      const result = await ctx.authorizer.authorizePayment(ctx.request())
      expect(result.error.code).toBe('UNSUPPORTED_ASSET')
      await expectNothingReservedOrSigned(ctx)
    })

    it('returns UNSUPPORTED_ASSET when the asset has no daily limit configured', async () => {
      const ctx = setup({ dailyLimits: {} })
      const result = await ctx.authorizer.authorizePayment(ctx.request())
      expect(result.error.code).toBe('UNSUPPORTED_ASSET')
      await expectNothingReservedOrSigned(ctx)
    })

    it('compares addresses without caring about case', async () => {
      const ctx = setup({ rules: { allowedRecipients: [PAY_TO.toUpperCase().replace('0X', '0x')] } })
      const result = await ctx.authorizer.authorizePayment(ctx.request())
      expect(result.status).toBe('signed')
    })

    it('throws a TypeError when the intent is malformed (a caller bug, not a denial)', async () => {
      const ctx = setup()
      await expect(ctx.authorizer.authorizePayment(ctx.request({ amount: 20_000 }))).rejects.toBeInstanceOf(TypeError)
      await expectNothingReservedOrSigned(ctx)
    })

    it.each([
      ['a number amount', { amount: 20_000 }, {}],
      ['a zero amount', { amount: 0n }, {}],
      ['a nonce that is not 32 bytes', { nonce: '0x1234' }, {}],
      ['a validity that ends before it starts', { validBefore: VALID_AFTER }, {}],
      ['a validAfter too large to be a date', { validAfter: Number.MAX_SAFE_INTEGER - 1000, validBefore: Number.MAX_SAFE_INTEGER - 700 }, {}],
      ['an empty fingerprint', {}, { fingerprint: '' }],
      ['a balance that is not a bigint', {}, { observedBalance: 1_000_000 }]
    ])('throws a TypeError for %s', async (_name, intentOverrides, requestOverrides) => {
      const ctx = setup()
      await expect(ctx.authorizer.authorizePayment(ctx.request(intentOverrides, requestOverrides))).rejects.toBeInstanceOf(TypeError)
      await expectNothingReservedOrSigned(ctx)
    })
  })

  describe('signing', () => {
    it('books the payment on the UTC day of the signing, not of the clock-skew margin before it', async () => {
      const midnight = Math.floor(Date.UTC(2026, 11, 5) / 1000)
      const ctx = setup()

      const result = await ctx.authorizer.authorizePayment(ctx.request({ validAfter: midnight - 5, validBefore: midnight + 295 }))

      expect(result.entry.utcDay).toBe('2026-12-05')
    })

    it('signs once and leaves the reservation pending', async () => {
      const ctx = setup()
      const request = ctx.request()
      const result = await ctx.authorizer.authorizePayment(request)

      expect(result.status).toBe('signed')
      expect(result.signature).toBe('0x' + 'ab'.repeat(65))
      expect(result.entry).toMatchObject({
        budgetId: 'b1',
        paymentId: 'p1',
        fingerprint: 'fp-1',
        utcDay: '2026-12-04',
        network: NETWORK,
        assetId: 'USDC',
        amount: 20_000n,
        nonce: NONCE,
        status: 'pending'
      })
      expect(ctx.account.state.signCalls).toBe(1)
      expect(await ctx.store.get(KEY)).toEqual(result.entry)
    })

    it('signs the typed data rebuilt from the intent, not the object the caller passed', async () => {
      const ctx = setup()
      const request = ctx.request()
      // A getter that tells the truth the first time it is read (the comparison) and lies afterwards (a signer reading it again).
      let reads = 0
      const message = { ...request.typedData.message }
      Object.defineProperty(message, 'value', { enumerable: true, get: () => (++reads === 1 ? 20_000n : 999_999n) })

      const result = await ctx.authorizer.authorizePayment({ ...request, typedData: { ...request.typedData, message } })

      expect(result.status).toBe('signed')
      expect(ctx.account.state.typedData).toEqual([typedDataOf(request.intent)])
      expect(ctx.account.state.typedData[0].message.value).toBe(20_000n)
    })

    it('does not sign when the reservation outcome is not a known one', async () => {
      const store = { ...createMemorySpendStore(), reservePending: async () => ({ outcome: 'WON', entry: {} }) }
      const ctx = setup({ store })

      await expect(ctx.authorizer.authorizePayment(ctx.request())).rejects.toThrow(/unknown outcome/)
      expect(ctx.account.state.signCalls).toBe(0)
    })

    it('keeps the payment pending when the signer returns something that is not a signature', async () => {
      const ctx = setup()
      ctx.account.signTypedData = async () => undefined

      await expect(ctx.authorizer.authorizePayment(ctx.request())).rejects.toThrow(/signer failed/)
      expect((await ctx.store.get(KEY)).status).toBe('pending')
    })

    it('works with the real codec: a legitimate offer signs once, a wrong EIP-712 domain does not', async () => {
      const run = async (domainName) => {
        const ctx = setup()
        const { intent, fingerprint, observedBalance } = ctx.request()
        const raw = { scheme: 'exact', network: NETWORK, asset: USDC.contract, amount: '20000', payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: domainName, version: '2' } }
        const option = { scheme: 'exact', network: NETWORK, asset: USDC.contract, amount: 20_000n, payTo: PAY_TO, maxTimeoutSeconds: 300, raw }
        const sign = async (typedData) => {
          const result = await ctx.authorizer.authorizePayment({ intent, fingerprint, typedData, observedBalance })
          if (result.status !== 'signed') throw result.error ?? new Error(result.status)
          return result.signature
        }
        return { ctx, outcome: await createX402Codec().buildPayment({ option, intent, sign }).then((headers) => ({ headers }), (error) => ({ error })) }
      }

      const good = await run('USDC')
      expect(good.outcome.headers['PAYMENT-SIGNATURE']).toEqual(expect.any(String))
      expect(good.ctx.account.state.signCalls).toBe(1)
      expect((await good.ctx.store.get(KEY)).status).toBe('pending')

      const bad = await run('USD Coin') // a seller-chosen domain name that is not the catalog one
      expect(bad.outcome.error.code).toBe('INTENT_MISMATCH')
      expect(bad.ctx.account.state.signCalls).toBe(0)
      expect((await bad.ctx.store.get(KEY)).status).toBe('rejected')
    })
  })

  describe('budget', () => {
    it('lets two payments with different ids pass and blocks the third before signing', async () => {
      const ctx = setup()
      const first = await ctx.authorizer.authorizePayment(ctx.request({ paymentId: 'p1' }))
      const second = await ctx.authorizer.authorizePayment(ctx.request({ paymentId: 'p2', nonce: '0x' + '44'.repeat(32) }))
      const third = await ctx.authorizer.authorizePayment(ctx.request({ paymentId: 'p3', nonce: '0x' + '55'.repeat(32) }))

      expect([first.status, second.status]).toEqual(['signed', 'signed'])
      expect(third.status).toBe('rejected')
      expect(third.error.code).toBe('DAILY_BUDGET_EXCEEDED')
      expect(ctx.account.state.signCalls).toBe(2)
      expect(await ctx.store.get({ budgetId: 'b1', paymentId: 'p3' })).toBeNull()
    })

    it('rejects with NO_FUNDED_NETWORK when the free balance is not enough', async () => {
      const ctx = setup()
      const result = await ctx.authorizer.authorizePayment(ctx.request({}, { observedBalance: 19_999n }))
      expect(result.error.code).toBe('NO_FUNDED_NETWORK')
      await expectNothingReservedOrSigned(ctx)
    })
  })

  describe('payment ids', () => {
    it('returns existing for the same id and fingerprint, without a second signature', async () => {
      const ctx = setup()
      const first = await ctx.authorizer.authorizePayment(ctx.request())
      const again = await ctx.authorizer.authorizePayment(ctx.request())

      expect(again.status).toBe('existing')
      expect(again.entry).toEqual(first.entry)
      expect(ctx.account.state.signCalls).toBe(1)
    })

    it('returns PAYMENT_ID_CONFLICT for the same id with another fingerprint', async () => {
      const ctx = setup()
      await ctx.authorizer.authorizePayment(ctx.request())
      const result = await ctx.authorizer.authorizePayment(ctx.request({}, { fingerprint: 'fp-other' }))

      expect(result.status).toBe('rejected')
      expect(result.error.code).toBe('PAYMENT_ID_CONFLICT')
      expect(ctx.account.state.signCalls).toBe(1)
    })

    it('produces at most one signature and one spend for two simultaneous calls with the same id', async () => {
      const ctx = setup()
      const results = await Promise.all([
        ctx.authorizer.authorizePayment(ctx.request()),
        ctx.authorizer.authorizePayment(ctx.request())
      ])

      expect(results.map((result) => result.status).sort()).toEqual(['existing', 'signed'])
      expect(ctx.account.state.signCalls).toBe(1)
      expect(await ctx.store.getReserved({ payer: '0x' + 'aa'.repeat(20), network: NETWORK, asset: USDC.contract })).toBe(20_000n)
    })
  })

  describe('typed data vs intent', () => {
    const tamper = (change) => (typedData) => {
      const copy = structuredClone({ ...typedData, message: { ...typedData.message, value: String(typedData.message.value), validAfter: String(typedData.message.validAfter), validBefore: String(typedData.message.validBefore) } })
      change(copy)
      return copy
    }

    it.each([
      ['message.value', (copy) => { copy.message.value = '20001' }],
      ['message.to', (copy) => { copy.message.to = '0x' + '98'.repeat(20) }],
      ['message.from', (copy) => { copy.message.from = '0x' + '98'.repeat(20) }],
      ['message.validBefore', (copy) => { copy.message.validBefore = String(VALID_AFTER + 301) }],
      ['message.nonce', (copy) => { copy.message.nonce = '0x' + '77'.repeat(32) }],
      ['an extra message field', (copy) => { copy.message.extra = '1' }],
      ['domain.chainId', (copy) => { copy.domain.chainId = 1 }],
      ['domain.verifyingContract', (copy) => { copy.domain.verifyingContract = '0x' + 'dd'.repeat(20) }],
      ['domain.name', (copy) => { copy.domain.name = 'Other' }],
      ['primaryType', (copy) => { copy.primaryType = 'Permit' }],
      ['a type definition', (copy) => { copy.types.TransferWithAuthorization[2].type = 'uint128' }]
    ])('returns INTENT_MISMATCH when %s differs, without signing, and closes the reservation as rejected', async (_name, change) => {
      const ctx = setup()
      const request = ctx.request()
      const result = await ctx.authorizer.authorizePayment({ ...request, typedData: tamper(change)(request.typedData) })

      expect(result.status).toBe('rejected')
      expect(result.error.code).toBe('INTENT_MISMATCH')
      expect(ctx.account.state.signCalls).toBe(0)
      const entry = await ctx.store.get(KEY)
      expect(entry.status).toBe('rejected')
      expect(entry.evidence).toMatchObject({ kind: 'rejected_before_signing', code: 'INTENT_MISMATCH' })
    })

    it('accepts the same values written as strings or in other letter case', async () => {
      const ctx = setup()
      const request = ctx.request()
      const typedData = tamper((copy) => { copy.message.to = copy.message.to.toUpperCase().replace('0X', '0x') })(request.typedData)
      const result = await ctx.authorizer.authorizePayment({ ...request, typedData })
      expect(result.status).toBe('signed')
    })
  })

  describe('signer failures', () => {
    it('releases as rejected and keeps the cause when the policy denies signTypedData', async () => {
      const denial = Object.assign(new Error('signature denied by rule deny-all'), { name: 'PolicyViolationError', policyId: 'p', ruleName: 'deny-all' })
      const ctx = setup({ accountOptions: { signError: denial } })
      const result = await ctx.authorizer.authorizePayment(ctx.request())

      expect(result.status).toBe('rejected')
      expect(result.error.code).toBe('POLICY_DENIED')
      expect(result.error.cause).toBe(denial)
      expect(ctx.account.state.signatures).toBe(0)
      const entry = await ctx.store.get(KEY)
      expect(entry.status).toBe('rejected')
      expect(entry.evidence).toMatchObject({ kind: 'rejected_before_signing', code: 'POLICY_DENIED' })
    })

    it('throws with the cause and leaves the reservation pending when the signer fails in an unknown way', async () => {
      const failure = new Error('socket hang up')
      const ctx = setup({ accountOptions: { signError: failure } })

      await expect(ctx.authorizer.authorizePayment(ctx.request())).rejects.toMatchObject({ cause: failure })
      expect((await ctx.store.get(KEY)).status).toBe('pending')
      expect(await ctx.store.getReserved({ payer: '0x' + 'aa'.repeat(20), network: NETWORK, asset: USDC.contract })).toBe(20_000n)
    })

    it('returns existing, already rejected, for the same id after a policy denial', async () => {
      const denial = Object.assign(new Error('denied'), { name: 'PolicyViolationError' })
      const ctx = setup({ accountOptions: { signError: denial } })
      await ctx.authorizer.authorizePayment(ctx.request())
      const again = await ctx.authorizer.authorizePayment(ctx.request())

      expect(again.status).toBe('existing')
      expect(again.entry.status).toBe('rejected')
      expect(ctx.account.state.signCalls).toBe(1)
    })

    it('throws and keeps the payment pending when releasing after a policy denial fails', async () => {
      const failure = new Error('database is locked')
      const denial = Object.assign(new Error('denied'), { name: 'PolicyViolationError' })
      const store = { ...createMemorySpendStore(), release: async () => { throw failure } }
      const ctx = setup({ accountOptions: { signError: denial }, store })

      await expect(ctx.authorizer.authorizePayment(ctx.request())).rejects.toMatchObject({ cause: failure })
      expect((await ctx.store.get(KEY)).status).toBe('pending')
    })

    it('does not sign again for the same id after an ambiguous failure', async () => {
      const ctx = setup({ accountOptions: { signError: new Error('socket hang up') } })
      await ctx.authorizer.authorizePayment(ctx.request()).catch(() => {})
      const again = await ctx.authorizer.authorizePayment(ctx.request())

      expect(again.status).toBe('existing')
      expect(ctx.account.state.signCalls).toBe(1)
    })
  })

  describe('store failures', () => {
    it('throws with the cause and signs nothing when the store fails while reserving', async () => {
      const failure = new Error('database is locked')
      const store = { ...createMemorySpendStore(), reservePending: async () => { throw failure } }
      const ctx = setup({ store })

      await expect(ctx.authorizer.authorizePayment(ctx.request())).rejects.toMatchObject({ cause: failure })
      expect(ctx.account.state.signCalls).toBe(0)
    })

    it('throws with the cause and reserves nothing when the account is not available', async () => {
      const failure = new Error('wallet is locked')
      const ctx = setup()
      const authorizer = createAuthorizer({
        networks: [{ network: NETWORK, getAccount: async () => { throw failure } }],
        assets: ASSET_CATALOG,
        rules: { allowedOrigins: [ORIGIN], allowedRecipients: [PAY_TO], maxPerPayment: { USDC: 20_000n }, maxValiditySeconds: 300 },
        budget: { id: 'b1', dailyLimits: { USDC: 50_000n }, store: ctx.store }
      })

      await expect(authorizer.authorizePayment(ctx.request())).rejects.toMatchObject({ cause: failure })
      expect(await ctx.store.get(KEY)).toBeNull()
    })
  })
})
