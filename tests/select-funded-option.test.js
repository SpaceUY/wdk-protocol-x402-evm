import { ASSET_CATALOG } from '../src/networks/asset-catalog.js'
import { selectFundedOption } from '../src/networks/select-funded-option.js'
import { PaymentError } from '../src/errors.js'
import { createFakeAccount } from './fakes/fake-account.js'
import { createFakeSpendStore } from './fakes/fake-spend-store.js'

const BASE_SEPOLIA = 'eip155:84532'
const OTHER_NETWORK = 'eip155:8453'
const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const OTHER_USDC = '0x' + '22'.repeat(20)
const PAY_TO = '0x209693Bc6afc0C5328bA36FaF03C514EF312287C'
const OTHER_PAY_TO = '0x' + '33'.repeat(20)
const PAYER = '0x' + 'aa'.repeat(20)

// A second network so the order between networks can be told apart from the order of the offers.
const assets = [
  ...ASSET_CATALOG,
  { network: OTHER_NETWORK, contract: OTHER_USDC, logicalAsset: 'USDC', decimals: 6, eip712Domain: { name: 'USD Coin', version: '2' } }
]

const option = (overrides = {}) => ({
  scheme: 'exact',
  network: BASE_SEPOLIA,
  asset: USDC,
  amount: 20_000n,
  payTo: PAY_TO,
  maxTimeoutSeconds: 300,
  raw: {},
  ...overrides
})

const rules = (overrides = {}) => ({
  allowedOrigins: ['https://seller.example'],
  allowedRecipients: [PAY_TO],
  maxPerPayment: { USDC: 50_000n },
  maxValiditySeconds: 300,
  ...overrides
})

// One fake account per network, each with its own token balance.
const wallet = (balancesByNetwork) => {
  const accounts = {}
  const networks = Object.entries(balancesByNetwork).map(([network, balances]) => {
    accounts[network] = createFakeAccount({ address: PAYER, balances })
    return { network, getAccount: async () => accounts[network] }
  })
  return { networks, accounts }
}

const select = (args) => selectFundedOption({ options: [option()], assets, rules: rules(), store: createFakeSpendStore(), ...args })

const totalSignatures = (accounts) => Object.values(accounts).reduce((sum, account) => sum + account.state.signatures, 0)

describe('asset catalog', () => {
  test('has the test USDC of Base Sepolia, as @x402/evm knows it', () => {
    expect(ASSET_CATALOG).toEqual([{
      network: BASE_SEPOLIA,
      contract: USDC,
      logicalAsset: 'USDC',
      decimals: 6,
      eip712Domain: { name: 'USDC', version: '2' }
    }])
  })
})

describe('selectFundedOption', () => {
  test('selects the offer of a network with enough balance and reports what it read', async () => {
    const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })
    const offer = option()

    const result = await select({ options: [offer], networks })

    expect(result).toEqual({ status: 'selected', option: offer, asset: ASSET_CATALOG[0], payer: PAYER, observedBalance: 100_000n })
  })

  test('accepts a balance that is exactly the amount', async () => {
    const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 20_000n } })

    await expect(select({ networks })).resolves.toMatchObject({ status: 'selected' })
  })

  describe('free balance', () => {
    const reservation = (overrides = {}) => ({ payer: PAYER, network: BASE_SEPOLIA, asset: USDC, amount: 90_000n, ...overrides })

    test('subtracts what open reservations already hold', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })

      const result = await select({ networks, store: createFakeSpendStore([reservation()]) })

      expect(result).toMatchObject({ status: 'rejected', error: { code: 'NO_FUNDED_NETWORK' } })
    })

    test('does not count reservations of another payer, network or token', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })
      const store = createFakeSpendStore([
        reservation({ payer: '0x' + 'bb'.repeat(20) }),
        reservation({ network: OTHER_NETWORK }),
        reservation({ asset: OTHER_USDC })
      ])

      await expect(select({ networks, store })).resolves.toMatchObject({ status: 'selected' })
    })

    test('keeps the observed balance as read, not the free one', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })

      const result = await select({ networks, store: createFakeSpendStore([reservation({ amount: 30_000n })]) })

      expect(result).toMatchObject({ status: 'selected', observedBalance: 100_000n })
    })
  })

  describe('order', () => {
    const base = option()
    const other = option({ network: OTHER_NETWORK, asset: OTHER_USDC })
    const funded = { [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n }, [OTHER_NETWORK]: { [OTHER_USDC.toLowerCase()]: 100_000n } }

    test('when the first network has no free balance because of reservations, picks the next one', async () => {
      const { networks } = wallet(funded)
      const store = createFakeSpendStore([{ payer: PAYER, network: BASE_SEPOLIA, asset: USDC, amount: 100_000n }])

      const result = await select({ options: [base, other], networks, store })

      expect(result).toMatchObject({ status: 'selected', option: other })
    })

    test('follows the order of the configured networks, not the order of the offers', async () => {
      const { networks } = wallet(funded)

      const result = await select({ options: [base, other], networks: [...networks].reverse() })

      expect(result).toMatchObject({ status: 'selected', option: other })
    })

    test('inside one network keeps the order of the offers', async () => {
      const { networks } = wallet(funded)
      const first = option({ amount: 10_000n })
      const second = option({ amount: 20_000n })

      const result = await select({ options: [first, second], networks })

      expect(result).toMatchObject({ status: 'selected', option: first })
    })

    test('inside one network skips an offer the balance cannot cover and takes the next', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 15_000n } })
      const expensive = option({ amount: 20_000n })
      const cheap = option({ amount: 10_000n })

      const result = await select({ options: [expensive, cheap], networks })

      expect(result).toMatchObject({ status: 'selected', option: cheap })
    })
  })

  describe('rejections', () => {
    const cases = [
      ['NO_FUNDED_NETWORK', 'no network has balance', {}, { balance: 19_999n }],
      ['NO_FUNDED_NETWORK', 'the network of the offer is not configured', { options: [option({ network: 'eip155:1' })] }],
      ['NO_FUNDED_NETWORK', 'the offer has no options', { options: [] }],
      ['UNSUPPORTED_ASSET', 'the token is not in the catalog', { options: [option({ asset: '0x' + '44'.repeat(20) })] }],
      ['UNSUPPORTED_ASSET', 'the token is in the catalog but for another network', { options: [option({ asset: OTHER_USDC })] }],
      ['UNSUPPORTED_SCHEME', 'the scheme is not exact', { options: [option({ scheme: 'upto' })] }],
      ['RECIPIENT_NOT_ALLOWED', 'the recipient is not allowed', { options: [option({ payTo: OTHER_PAY_TO })] }],
      ['AMOUNT_ABOVE_LIMIT', 'the amount is above the limit per payment', { options: [option({ amount: 50_001n })] }],
      ['AMOUNT_ABOVE_LIMIT', 'the logical asset has no limit configured', { rules: rules({ maxPerPayment: {} }) }],
      ['AUTHORIZATION_TOO_LONG', 'the offer asks for a longer validity than allowed', { options: [option({ maxTimeoutSeconds: 301 })] }],
      ['UNSUPPORTED_SCHEME', 'the offer asks for no validity', { options: [option({ maxTimeoutSeconds: 0 })] }],
      ['UNSUPPORTED_SCHEME', 'the offer asks for a validity that is not a whole number of seconds', { options: [option({ maxTimeoutSeconds: 60.5 })] }]
    ]

    test.each(cases)('%s when %s, with zero signatures', async (code, _reason, args, { balance = 100_000n } = {}) => {
      const { networks, accounts } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: balance } })

      const result = await select({ networks, ...args })

      expect(result.status).toBe('rejected')
      expect(result.error).toBeInstanceOf(PaymentError)
      expect(result.error.code).toBe(code)
      expect(totalSignatures(accounts)).toBe(0)
    })

    test('accepts an offer of one second of validity', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })

      const result = await select({ networks, options: [option({ maxTimeoutSeconds: 1 })] })

      expect(result.status).toBe('selected')
    })

    test('says which network lacked balance, how much was free and how much the payment needed', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 5_000n } })

      const { error } = await select({ networks })

      expect(error.message).toContain(BASE_SEPOLIA)
      expect(error.message).toContain('5000')
      expect(error.message).toContain('20000')
    })

    test('says why an offer was discarded when no offer is left', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })

      const { error } = await select({ networks, options: [option({ payTo: OTHER_PAY_TO })] })

      expect(error.message).toMatch(/recipient/i)
    })

    test('a discarded offer does not stop a compatible one from being selected', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })
      const good = option()

      const result = await select({ networks, options: [option({ asset: '0x' + '44'.repeat(20) }), option({ scheme: 'upto' }), good] })

      expect(result).toMatchObject({ status: 'selected', option: good })
    })

    test('discards an offer whose token or recipient is not 0x and 40 hex characters, and keeps the others', async () => {
      const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })
      const good = option()

      const result = await select({ networks, options: [option({ payTo: '0X' + PAY_TO.slice(2) }), option({ asset: '0X' + USDC.slice(2) }), good] })

      expect(result).toMatchObject({ status: 'selected', option: good })
    })

    test('does not read any balance when no offer is compatible', async () => {
      const { networks, accounts } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })

      await select({ networks, options: [option({ payTo: OTHER_PAY_TO })] })

      expect(accounts[BASE_SEPOLIA].state.balanceReads).toBe(0)
    })
  })

  test('compares addresses ignoring case and pays the recipient as the allowlist spells it', async () => {
    const { networks } = wallet({ [BASE_SEPOLIA]: { [USDC.toLowerCase()]: 100_000n } })
    const offer = option({ asset: USDC.toLowerCase(), payTo: '0x' + PAY_TO.slice(2).toUpperCase() })

    await expect(select({ networks, options: [offer] })).resolves.toMatchObject({ status: 'selected', option: { ...offer, payTo: PAY_TO } })
  })

  test('a failing balance read is an infra error, not a rejection', async () => {
    const broken = { getAddress: async () => PAYER, getTokenBalance: async () => { throw new Error('rpc down') }, signTypedData: async () => '0x' }
    const networks = [{ network: BASE_SEPOLIA, getAccount: async () => broken }]

    await expect(select({ networks })).rejects.toThrow('rpc down')
  })
})
