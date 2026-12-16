import { X402Protocol } from '@tetherto/wdk-wallet/protocols'

import { X402ProtocolEvm } from '../src/native/x402-protocol-evm.js'
import { createMemorySpendStore } from '../src/budget/create-memory-spend-store.js'
import { ASSET_CATALOG } from '../src/networks/asset-catalog.js'
import { authorizeRequestOf, NETWORK, rulesOf } from './fakes/authorize-request.js'
import { createFakeAccount } from './fakes/fake-account.js'

const KEY = { budgetId: 'b1', paymentId: 'p1' }

function setup ({ account = createFakeAccount(), rules = rulesOf(), dailyLimits = { USDC: 50_000n } } = {}) {
  const store = createMemorySpendStore()
  const protocol = new X402ProtocolEvm(account, {
    network: NETWORK,
    assets: ASSET_CATALOG,
    rules,
    budget: { id: 'b1', dailyLimits, store }
  })
  return { account, store, protocol }
}

describe('X402ProtocolEvm', () => {
  it('extends X402Protocol and keeps the account and the config of the base class', () => {
    const { protocol, account } = setup()
    expect(protocol).toBeInstanceOf(X402Protocol)
    expect(protocol._account).toBe(account)
  })

  it.each([
    ['a maxPerPayment with decimals', { rules: rulesOf({ maxPerPayment: { USDC: '0.02' } }) }],
    ['a dailyLimits with decimals', { dailyLimits: { USDC: '0.02' } }],
    ['a missing maxValiditySeconds', { rules: rulesOf({ maxValiditySeconds: undefined }) }],
    ['a missing allowedRecipients', { rules: rulesOf({ allowedRecipients: undefined }) }],
    ['a malformed address in allowedRecipients', { rules: rulesOf({ allowedRecipients: ['0x1234'] }) }],
    ['an allowedOrigins that is not an array', { rules: rulesOf({ allowedOrigins: 'https://seller.example' }) }]
  ])('refuses %s when it is created, with zero signatures', (_name, options) => {
    const account = createFakeAccount()

    expect(() => setup({ account, ...options })).toThrow(expect.objectContaining({ name: 'PaymentError', code: 'INVALID_CONFIG' }))
    expect(account.state.signatures).toBe(0)
  })

  it('has authorizePayment as its only public method', () => {
    expect(Object.getOwnPropertyNames(X402ProtocolEvm.prototype).sort()).toEqual(['authorizePayment', 'constructor'])
  })

  it('answers like createAuthorizer: signs twice, then DAILY_BUDGET_EXCEEDED with no third signature', async () => {
    const { protocol, account } = setup()

    const first = await protocol.authorizePayment(authorizeRequestOf({ paymentId: 'p1' }))
    const second = await protocol.authorizePayment(authorizeRequestOf({ paymentId: 'p2' }))
    const third = await protocol.authorizePayment(authorizeRequestOf({ paymentId: 'p3' }))

    expect([first.status, second.status]).toEqual(['signed', 'signed'])
    expect(third).toMatchObject({ status: 'rejected', error: { code: 'DAILY_BUDGET_EXCEEDED' } })
    expect(account.state.signatures).toBe(2)
  })

  it('answers PAYMENT_ID_CONFLICT when the same paymentId comes with another resource', async () => {
    const { protocol, account } = setup()
    await protocol.authorizePayment(authorizeRequestOf())

    const result = await protocol.authorizePayment(authorizeRequestOf({ fingerprint: 'fp-other' }))

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'PAYMENT_ID_CONFLICT' } })
    expect(account.state.signatures).toBe(1)
  })

  it('answers existing for the same paymentId and the same resource', async () => {
    const { protocol, account } = setup()
    await protocol.authorizePayment(authorizeRequestOf())

    const result = await protocol.authorizePayment(authorizeRequestOf())

    expect(result.status).toBe('existing')
    expect(account.state.signatures).toBe(1)
  })

  it('works with an account that hides its _ members', async () => {
    const raw = createFakeAccount()
    raw._seed = 'never read by the protocol'
    const hidden = new Proxy(raw, { get: (target, property) => (typeof property === 'string' && property.startsWith('_') ? undefined : target[property]) })
    const { protocol, store } = setup({ account: hidden })
    expect(hidden._seed).toBeUndefined()

    const result = await protocol.authorizePayment(authorizeRequestOf())

    expect(result.status).toBe('signed')
    expect(await store.get(KEY)).toMatchObject({ status: 'pending' })
  })
})
