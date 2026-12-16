import { jest } from '@jest/globals'

import { createMemorySpendStore } from '../src/budget/create-memory-spend-store.js'
import { createX402Client } from '../src/client/create-x402-client.js'
import { reconcilePayment } from '../src/reconcile/reconcile-payment.js'
import { createFakeChain } from './fakes/fake-chain.js'

const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const PAY_TO = '0x209693Bc6afc0C5328bA36FaF03C514EF312287C'
const PAYER = '0x' + 'aa'.repeat(20)
const NETWORK = 'eip155:84532'
const NONCE = '0x' + '11'.repeat(32)
const TX_HASH = '0x' + 'ef'.repeat(32)
const VALID_BEFORE = 1_700_000_300
const KEY = { budgetId: 'budget-1', paymentId: 'pay-1' }
const MATCH = { matches: true, txHash: TX_HASH }
const CANCELED = { matches: false, canceled: true, txHash: TX_HASH }
const SELLER_TX = '0x' + '5e'.repeat(32)

const baseEntry = (overrides = {}) => ({
  ...KEY,
  fingerprint: 'fp-1',
  utcDay: '2023-11-14',
  network: NETWORK,
  assetId: 'USDC',
  contract: USDC,
  amount: 20_000n,
  payer: PAYER,
  payTo: PAY_TO,
  validAfter: 1_700_000_000,
  validBefore: VALID_BEFORE,
  nonce: NONCE,
  ...overrides
})

async function setup ({ chain = createFakeChain(), entry = baseEntry() } = {}) {
  const store = createMemorySpendStore()
  await store.reservePending(entry, { dailyLimit: 1_000_000n, observedBalance: 1_000_000n })
  const events = []
  const statusAtEvent = []
  const emit = async (event) => {
    events.push(event)
    statusAtEvent.push((await store.get(entry)).status)
  }
  const reconcile = () => reconcilePayment({ key: KEY, store, chain, emit })
  return { store, chain, events, statusAtEvent, reconcile }
}

const secretError = (name) => Object.assign(new Error('https://rpc.example/v2/SECRET-API-KEY failed'), { name })

describe('reconcilePayment: unknown and closed attempts', () => {
  test('throws for a key the store does not know', async () => {
    const { store, chain } = await setup()

    await expect(reconcilePayment({ key: { ...KEY, paymentId: 'nope' }, store, chain, emit: async () => {} })).rejects.toThrow('Unknown payment')
    expect(chain.total()).toBe(0)
  })

  test('returns the stored state of a settlement verified on chain without touching the chain', async () => {
    const { store, chain, events, reconcile } = await setup()
    await store.confirm(KEY, { kind: 'settlement', txHash: TX_HASH, source: 'chain' })

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: TX_HASH, payment: { amount: 20_000n, payer: PAYER, payTo: PAY_TO, nonce: NONCE } })
    expect(result.payment).not.toHaveProperty('origin')
    expect(result.payment).not.toHaveProperty('path')
    expect(chain.total()).toBe(0)
    expect(events).toEqual([])
  })

  test('returns the stored state of a released and of a rejected attempt without touching the chain', async () => {
    const released = await setup()
    await released.store.release(KEY, { kind: 'expired_unsettled' })
    const rejected = await setup()
    await rejected.store.release(KEY, { kind: 'rejected_before_signing', code: 'POLICY_DENIED', detail: 'no' })

    expect(await released.reconcile()).toEqual({ status: 'released', paymentId: 'pay-1', evidence: { kind: 'expired_unsettled' } })
    expect(await rejected.reconcile()).toMatchObject({ status: 'rejected', paymentId: 'pay-1', error: { code: 'POLICY_DENIED' } })
    expect(released.chain.total() + rejected.chain.total()).toBe(0)
  })
})

describe('reconcilePayment: the transfer happened', () => {
  test('a used nonce with a matching transfer settles, confirms the spend and emits settled after persisting', async () => {
    const chain = createFakeChain({ used: true, transfer: MATCH })
    const { store, events, statusAtEvent, reconcile } = await setup({ chain })

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: TX_HASH })
    expect(await store.get(KEY)).toMatchObject({ status: 'settled', evidence: { kind: 'settlement', txHash: TX_HASH, source: 'chain' } })
    expect(events).toEqual([{ type: 'settled', paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n, txHash: TX_HASH }])
    expect(statusAtEvent).toEqual(['settled'])
  })

  test('asks the chain with the payment data of the entry', async () => {
    const chain = createFakeChain({ used: true, transfer: MATCH })
    const { reconcile } = await setup({ chain })

    await reconcile()

    expect(chain.queries.isAuthorizationUsed[0]).toEqual({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE })
    expect(chain.queries.findTransfer[0]).toEqual({ network: NETWORK, contract: USDC, payer: PAYER, payTo: PAY_TO, amount: 20_000n, nonce: NONCE, txHash: undefined })
  })

  test('never passes the txHash of the seller to findTransfer: the transfer is found by the nonce', async () => {
    const chain = createFakeChain({ used: true, transfer: MATCH })
    const { store, reconcile } = await setup({ chain })
    await store.confirm(KEY, { kind: 'settlement', txHash: SELLER_TX, source: 'seller' })

    await reconcile()

    expect(chain.queries.findTransfer[0]).not.toHaveProperty('txHash')
  })

  test.each([
    ['no transfer found', { matches: false }],
    ['a transfer that does not match', { matches: false, txHash: TX_HASH }]
  ])('a used nonce with %s stays pending and never confirms', async (_name, transfer) => {
    const chain = createFakeChain({ used: true, transfer })
    const { store, events, reconcile } = await setup({ chain })

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1' })
    expect(result.reason).toEqual(expect.any(String))
    expect((await store.get(KEY)).status).toBe('pending')
    expect(events).toEqual([])
  })

  test('a used nonce does not look at the expiry', async () => {
    const chain = createFakeChain({ used: true, transfer: { matches: false }, timestamp: VALID_BEFORE + 1000 })
    const { store, reconcile } = await setup({ chain })

    await reconcile()

    expect((await store.get(KEY)).status).toBe('pending')
    expect(chain.calls.getConfirmedTimestamp).toBe(0)
  })
})

describe('reconcilePayment: a settlement from the seller', () => {
  const settledBySeller = async (chain, evidence = { kind: 'settlement', txHash: SELLER_TX, source: 'seller' }) => {
    const context = await setup({ chain })
    await context.store.confirm(KEY, evidence)
    return { ...context, before: await context.store.get(KEY) }
  }

  test('the chain confirms it: the evidence becomes the chain one, with no new event', async () => {
    const { store, events, reconcile } = await settledBySeller(createFakeChain({ used: true, transfer: MATCH }))

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: TX_HASH })
    expect(await store.get(KEY)).toMatchObject({ status: 'settled', evidence: { kind: 'settlement', txHash: TX_HASH, source: 'chain' } })
    expect(events).toEqual([])
  })

  test('an entry without source is verified too', async () => {
    const { store, reconcile } = await settledBySeller(createFakeChain({ used: true, transfer: MATCH }), { kind: 'settlement', txHash: SELLER_TX })

    await reconcile()

    expect((await store.get(KEY)).evidence).toEqual({ kind: 'settlement', txHash: TX_HASH, source: 'chain' })
  })

  test('once verified, reconcile does not read the chain again', async () => {
    const { chain, reconcile } = await settledBySeller(createFakeChain({ used: true, transfer: MATCH }))

    const first = await reconcile()
    const reads = chain.total()

    expect(await reconcile()).toEqual(first)
    expect(chain.total()).toBe(reads)
  })

  test.each([
    ['no matching transfer', { used: true, transfer: { matches: false } }],
    ['an unused authorization that expired', { used: false, timestamp: VALID_BEFORE + 1 }],
    ['an unused authorization that has not expired', { used: false, timestamp: VALID_BEFORE - 1 }],
    ['a canceled authorization', { used: true, transfer: CANCELED, timestamp: VALID_BEFORE + 1 }],
    ['a chain that cannot be read', { used: () => { throw secretError('TimeoutError') } }]
  ])('%s leaves it as it is: settled, never released, with no event', async (_name, answers) => {
    const { store, events, before, reconcile } = await settledBySeller(createFakeChain(answers))

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: SELLER_TX })
    expect(await store.get(KEY)).toEqual(before)
    expect(events).toEqual([])
  })

  test('a store without verifySettlement keeps it as it is instead of throwing', async () => {
    const { store, events, before, reconcile } = await settledBySeller(createFakeChain({ used: true, transfer: MATCH }))
    delete store.verifySettlement

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'settled', paymentId: 'pay-1', txHash: SELLER_TX })
    expect(await store.get(KEY)).toEqual(before)
    expect(events).toEqual([])
  })
})

describe('reconcilePayment: the authorization expired unused', () => {
  test('an unused nonce with a confirmed timestamp after validBefore releases with expired_unsettled and emits released after persisting', async () => {
    const chain = createFakeChain({ used: false, timestamp: VALID_BEFORE + 1 })
    const { store, events, statusAtEvent, reconcile } = await setup({ chain })

    const result = await reconcile()

    expect(result).toEqual({ status: 'released', paymentId: 'pay-1', evidence: { kind: 'expired_unsettled' } })
    expect(await store.get(KEY)).toMatchObject({ status: 'released', evidence: { kind: 'expired_unsettled' } })
    expect(await store.getReserved({ payer: PAYER, network: NETWORK, asset: USDC })).toBe(0n)
    expect(events).toEqual([{ type: 'released', paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n }])
    expect(statusAtEvent).toEqual(['released'])
    expect(chain.calls.getConfirmedTimestamp).toBe(1)
    expect(chain.queries.getConfirmedTimestamp[0]).toBe(NETWORK)
  })

  test.each([
    ['equal to validBefore', VALID_BEFORE],
    ['before validBefore', VALID_BEFORE - 1]
  ])('a confirmed timestamp %s stays pending', async (_name, timestamp) => {
    const chain = createFakeChain({ used: false, timestamp })
    const { store, events, reconcile } = await setup({ chain })

    const result = await reconcile()

    expect(result).toMatchObject({ status: 'pending', paymentId: 'pay-1' })
    expect((await store.get(KEY)).status).toBe('pending')
    expect(events).toEqual([])
  })

  test('a reconcile that stays pending saves its reason in the store', async () => {
    const { store, reconcile } = await setup({ chain: createFakeChain({ used: false, timestamp: VALID_BEFORE }) })
    await store.notePending(KEY, 'The response has no readable receipt')

    const result = await reconcile()

    expect(result.reason).toBe('The authorization has not expired at the confirmed block yet')
    expect(await store.get(KEY)).toMatchObject({ status: 'pending', reason: result.reason })
  })

  test('a transfer that lands between the two reads settles instead of releasing', async () => {
    let reads = 0
    const chain = createFakeChain({ used: () => ++reads > 1, transfer: MATCH, timestamp: VALID_BEFORE + 1 })
    const { store, reconcile } = await setup({ chain })

    const result = await reconcile()

    expect(result.status).toBe('settled')
    expect((await store.get(KEY)).status).toBe('settled')
  })

  test('a nonce that is used by the time the expiry is confirmed without a matching transfer stays pending', async () => {
    let reads = 0
    const chain = createFakeChain({ used: () => ++reads > 1, transfer: { matches: false }, timestamp: VALID_BEFORE + 1 })
    const { store, reconcile } = await setup({ chain })

    const result = await reconcile()

    expect(result.status).toBe('pending')
    expect((await store.get(KEY)).status).toBe('pending')
  })
})

describe('reconcilePayment: the payer canceled the authorization', () => {
  test('a canceled authorization that expired is released with the cancel tx as evidence', async () => {
    const { store, events, reconcile } = await setup({ chain: createFakeChain({ used: true, transfer: CANCELED, timestamp: VALID_BEFORE + 1 }) })

    const result = await reconcile()

    expect(result).toEqual({
      status: 'released',
      paymentId: 'pay-1',
      evidence: { kind: 'expired_unsettled', txHash: TX_HASH, detail: 'canceled_by_payer' }
    })
    expect(await store.getReserved({ payer: PAYER, network: NETWORK, asset: USDC })).toBe(0n)
    expect(events).toEqual([{ type: 'released', paymentId: 'pay-1', network: NETWORK, assetId: 'USDC', amount: 20_000n }])
  })

  test('a canceled authorization that has not expired stays pending with its reason', async () => {
    const { store, events, reconcile } = await setup({ chain: createFakeChain({ used: true, transfer: CANCELED, timestamp: VALID_BEFORE }) })

    const result = await reconcile()

    expect(result.reason).toBe('The authorization was canceled by the payer and has not expired at the confirmed block yet')
    expect(await store.get(KEY)).toMatchObject({ status: 'pending', reason: result.reason })
    expect(events).toEqual([])
  })
})

describe('reconcilePayment: no evidence', () => {
  const failures = {
    'the nonce read': (name) => createFakeChain({ used: () => { throw secretError(name) } }),
    'the timestamp read': (name) => createFakeChain({ used: false, timestamp: () => { throw secretError(name) } }),
    'the timestamp read after a cancel': (name) => createFakeChain({ used: true, transfer: CANCELED, timestamp: () => { throw secretError(name) } }),
    'the transfer search': (name) => createFakeChain({ used: true, transfer: () => { throw secretError(name) } })
  }

  test.each(Object.keys(failures))('an error in %s stays pending and the reason carries only the error name', async (where) => {
    const { store, events, reconcile } = await setup({ chain: failures[where]('TimeoutError') })

    const result = await reconcile()

    expect(result.status).toBe('pending')
    expect(result.reason).toContain('TimeoutError')
    expect(result.reason).not.toContain('SECRET')
    expect(result.reason).not.toContain('rpc.example')
    expect((await store.get(KEY)).status).toBe('pending')
    expect(events).toEqual([])
  })

  test('a rejected RPC call with a non-Error value stays pending', async () => {
    const chain = createFakeChain({ used: () => { throw 'boom' } }) // eslint-disable-line no-throw-literal
    const { store, reconcile } = await setup({ chain })

    expect((await reconcile()).status).toBe('pending')
    expect((await store.get(KEY)).status).toBe('pending')
  })

  test('a far-future local clock alone never releases', async () => {
    const chain = createFakeChain({ used: false, timestamp: () => { throw secretError('TimeoutError') } })
    const { store, reconcile } = await setup({ chain })
    const farFuture = jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2099, 0, 1))

    try {
      expect((await reconcile()).status).toBe('pending')
      chain.answers.timestamp = VALID_BEFORE - 1
      expect((await reconcile()).status).toBe('pending')
    } finally {
      farFuture.mockRestore()
    }
    expect((await store.get(KEY)).status).toBe('pending')
  })
})

describe('reconcilePayment: repeating', () => {
  test('repeating after a settlement duplicates no record, no event and no chain read', async () => {
    const chain = createFakeChain({ used: true, transfer: MATCH })
    const { store, events, reconcile } = await setup({ chain })

    const first = await reconcile()
    const reads = chain.total()
    const second = await reconcile()

    expect(second).toEqual(first)
    expect(chain.total()).toBe(reads)
    expect(events).toHaveLength(1)
    expect(await store.getReserved({ payer: PAYER, network: NETWORK, asset: USDC })).toBe(0n)
  })

  test('repeating after a release duplicates no event and no chain read', async () => {
    const chain = createFakeChain({ used: false, timestamp: VALID_BEFORE + 1 })
    const { events, reconcile } = await setup({ chain })

    const first = await reconcile()
    const reads = chain.total()
    const second = await reconcile()

    expect(second).toEqual(first)
    expect(chain.total()).toBe(reads)
    expect(events).toHaveLength(1)
  })

  test('a pending attempt can be reconciled again when the evidence arrives', async () => {
    const chain = createFakeChain({ used: () => { throw secretError('TimeoutError') } })
    const { store, reconcile } = await setup({ chain })

    expect((await reconcile()).status).toBe('pending')
    chain.answers.used = false
    chain.answers.timestamp = VALID_BEFORE + 1

    expect((await reconcile()).status).toBe('released')
    expect((await store.get(KEY)).status).toBe('released')
  })
})

describe('client.payments.reconcile', () => {
  const clientOver = (store, chain, onPaymentEvent) => createX402Client({
    networks: [],
    assets: [],
    rules: { allowedOrigins: [], allowedRecipients: [], maxPerPayment: {}, maxValiditySeconds: 300 },
    budget: { id: 'budget-1', dailyLimits: {}, store },
    chain,
    authorizer: { authorizePayment: async () => { throw new Error('not used') } },
    onPaymentEvent
  })

  test('works with a new client over the same store after a restart', async () => {
    const { store } = await setup()
    const before = clientOver(store, createFakeChain({ used: () => { throw secretError('TimeoutError') } }))
    expect((await before.payments.reconcile('pay-1')).status).toBe('pending')

    const events = []
    const after = clientOver(store, createFakeChain({ used: true, transfer: MATCH }), (event) => { events.push(event) })
    const result = await after.payments.reconcile('pay-1')

    expect(result).toMatchObject({ status: 'settled', txHash: TX_HASH })
    expect((await store.get(KEY)).status).toBe('settled')
    expect(events.map((event) => event.type)).toEqual(['settled'])
  })

  test('two reconciliations at the same time emit one event', async () => {
    const { store } = await setup()
    const events = []
    const chain = createFakeChain({ used: true, transfer: MATCH })
    const client = clientOver(store, chain, (event) => { events.push(event) })

    const [a, b] = await Promise.all([client.payments.reconcile('pay-1'), client.payments.reconcile('pay-1')])

    expect(a).toEqual(b)
    expect(events).toHaveLength(1)
  })
})
