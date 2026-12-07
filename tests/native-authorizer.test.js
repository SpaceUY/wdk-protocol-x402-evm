import { createNativeAuthorizer } from '../src/native/create-native-authorizer.js'
import { X402ProtocolEvm } from '../src/native/x402-protocol-evm.js'
import { createMemorySpendStore } from '../src/budget/create-memory-spend-store.js'
import { ASSET_CATALOG } from '../src/networks/asset-catalog.js'
import { authorizeRequestOf, NETWORK, PAYER, rulesOf } from './fakes/authorize-request.js'
import { createGovernedAccount } from './fakes/fake-governed-account.js'

const KEY = { budgetId: 'b1', paymentId: 'p1' }
const LABEL = 'x402'

function setup ({ register = true, dailyLimits = { USDC: 50_000n } } = {}) {
  const store = createMemorySpendStore()
  const account = createGovernedAccount({ address: PAYER })
  if (register) {
    account.registerProtocol(LABEL, X402ProtocolEvm, {
      network: NETWORK,
      assets: ASSET_CATALOG,
      rules: rulesOf(),
      budget: { id: 'b1', dailyLimits, store }
    })
  }
  const authorizer = createNativeAuthorizer({ networks: [{ network: NETWORK, getAccount: async () => account }], label: LABEL })
  return { account, store, authorizer }
}

const expectNothingReservedOrSigned = async ({ store, account }) => {
  expect(await store.get(KEY)).toBeNull()
  expect(account.state.signCalls).toBe(0)
}

describe('createNativeAuthorizer', () => {
  it('signs through the protocol of the account', async () => {
    const { authorizer, account } = setup()

    const result = await authorizer.authorizePayment(authorizeRequestOf())

    expect(result.status).toBe('signed')
    expect(account.state.signatures).toBe(1)
    expect(account.calls.getX402Protocol).toEqual([LABEL])
  })

  it('picks the account by intent.network', async () => {
    const mainnet = createGovernedAccount()
    const { account: testnet } = setup()
    const authorizer = createNativeAuthorizer({
      networks: [
        { network: NETWORK, getAccount: async () => testnet },
        { network: 'eip155:1', getAccount: async () => mainnet }
      ],
      label: LABEL
    })

    await authorizer.authorizePayment(authorizeRequestOf({ intent: { network: 'eip155:1' } }))

    expect(mainnet.calls.getX402Protocol).toEqual([LABEL])
    expect(testnet.calls.getX402Protocol).toEqual([])
  })

  it('throws when the network has no configured account', async () => {
    const { authorizer } = setup()

    await expect(authorizer.authorizePayment(authorizeRequestOf({ intent: { network: 'eip155:1' } }))).rejects.toThrow('eip155:1')
  })

  it('rejects with PROTOCOL_UNAVAILABLE, the cause kept, when the protocol is not registered', async () => {
    const ctx = setup({ register: false })

    const result = await ctx.authorizer.authorizePayment(authorizeRequestOf())

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'PROTOCOL_UNAVAILABLE' } })
    expect(result.error.cause.message).toBe(`No x402 protocol registered for label: ${LABEL}.`)
    await expectNothingReservedOrSigned(ctx)
  })

  it('rejects with POLICY_DENIED, the cause kept, when a policy denies authorizePayment', async () => {
    const ctx = setup()
    ctx.account.policy.denyAuthorize = true

    const result = await ctx.authorizer.authorizePayment(authorizeRequestOf())

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'POLICY_DENIED' } })
    expect(result.error.cause).toMatchObject({ name: 'PolicyViolationError', ruleName: 'deny-authorizePayment' })
    await expectNothingReservedOrSigned(ctx)
  })

  it('rejects with POLICY_DENIED and releases the reservation when a policy denies signTypedData', async () => {
    const ctx = setup()
    ctx.account.policy.denySign = true

    const result = await ctx.authorizer.authorizePayment(authorizeRequestOf())

    expect(result).toMatchObject({ status: 'rejected', error: { code: 'POLICY_DENIED' } })
    expect(result.error.cause).toMatchObject({ name: 'PolicyViolationError', ruleName: 'deny-signTypedData' })
    expect(ctx.account.state.signatures).toBe(0)
    expect(await ctx.store.get(KEY)).toMatchObject({ status: 'rejected' })
  })

  it('rethrows an unexpected error that is not a policy denial', async () => {
    const ctx = setup()
    const boom = new Error('socket hang up')
    ctx.account.getX402Protocol = () => ({ authorizePayment: async () => { throw boom } })

    await expect(ctx.authorizer.authorizePayment(authorizeRequestOf())).rejects.toBe(boom)
  })

  it('keeps the limits of the module when there are no policies', async () => {
    const ctx = setup()

    const origin = await ctx.authorizer.authorizePayment(authorizeRequestOf({ intent: { origin: 'https://evil.test' } }))
    expect(origin).toMatchObject({ status: 'rejected', error: { code: 'ORIGIN_NOT_ALLOWED' } })
    expect(ctx.account.state.signCalls).toBe(0)

    await ctx.authorizer.authorizePayment(authorizeRequestOf({ paymentId: 'p1' }))
    await ctx.authorizer.authorizePayment(authorizeRequestOf({ paymentId: 'p2' }))
    const third = await ctx.authorizer.authorizePayment(authorizeRequestOf({ paymentId: 'p3' }))
    expect(third).toMatchObject({ status: 'rejected', error: { code: 'DAILY_BUDGET_EXCEEDED' } })
    expect(ctx.account.state.signatures).toBe(2)
  })
})
