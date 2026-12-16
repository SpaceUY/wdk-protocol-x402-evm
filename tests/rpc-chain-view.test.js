import { encodeFunctionData, pad, parseAbi, toEventSelector, toFunctionSelector } from 'viem'

import { PaymentError } from '../src/errors.js'
import { AUTHORIZATION_CANCELED_TOPIC, AUTHORIZATION_STATE_SELECTOR, AUTHORIZATION_USED_TOPIC, TRANSFER_TOPIC, createRpcChainView } from '../src/reconcile/rpc-chain-view.js'

const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const PAY_TO = '0x209693Bc6afc0C5328bA36FaF03C514EF312287C'
const PAYER = '0x' + 'aa'.repeat(20)
const OTHER = '0x' + 'bb'.repeat(20)
const NETWORK = 'eip155:84532'
const RPC_URL = 'https://rpc.example/v2/SECRET-API-KEY'
const NONCE = '0x' + '11'.repeat(32)
const TX_HASH = '0x' + 'ef'.repeat(32)
const AMOUNT = 20_000n
const LATEST = 1000
const CONFIRMED = LATEST - 2
const CONFIRMED_HEX = '0x' + CONFIRMED.toString(16)

const hex = (value) => '0x' + BigInt(value).toString(16)
const topicOf = (address) => pad(address.toLowerCase(), { size: 32 })

const transferLog = ({ address = USDC, from = PAYER, to = PAY_TO, amount = AMOUNT } = {}) => ({
  address: address.toLowerCase(),
  topics: [TRANSFER_TOPIC, topicOf(from), topicOf(to)],
  data: pad(hex(amount), { size: 32 }),
  transactionHash: TX_HASH
})
const usedLog = () => ({ address: USDC.toLowerCase(), topics: [AUTHORIZATION_USED_TOPIC, topicOf(PAYER), NONCE], data: '0x', transactionHash: TX_HASH })
const canceledLog = () => ({ ...usedLog(), topics: [AUTHORIZATION_CANCELED_TOPIC, topicOf(PAYER), NONCE] })
// Logs as a function of the requested range: `log` only answers for a range that holds `block`.
const logsAt = (block, log = usedLog()) => ({ fromBlock, toBlock }) =>
  BigInt(fromBlock) <= BigInt(block) && BigInt(block) <= BigInt(toBlock) ? [log] : []
const receiptOf = ({ status = '0x1', blockNumber = CONFIRMED, logs = [usedLog(), transferLog()] } = {}) => ({ status, blockNumber: hex(blockNumber), logs, transactionHash: TX_HASH })

// A node that speaks JSON-RPC: `state` holds the chain, `requests` records every call.
function createNode (overrides = {}) {
  const state = {
    latest: LATEST,
    stateOf: '0x' + '0'.repeat(64),
    timestamp: 1_700_000_500,
    logs: [usedLog()],
    receipt: receiptOf(),
    ...overrides
  }
  const requests = []
  const fetch = async (url, init) => {
    const { id, method, params } = JSON.parse(init.body)
    requests.push({ url, method, params, headers: init.headers, signal: init.signal })
    const result = {
      eth_blockNumber: () => hex(state.latest),
      eth_call: () => state.stateOf,
      eth_getBlockByNumber: () => ({ number: params[0], timestamp: hex(state.timestamp) }),
      eth_getLogs: () => typeof state.logs === 'function' ? state.logs(params[0]) : state.logs,
      eth_getTransactionReceipt: () => state.receipt
    }[method]
    if (!result) return Response.json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'no such method' } })
    return Response.json({ jsonrpc: '2.0', id, result: result() })
  }
  const logRanges = () => requests.filter((request) => request.method === 'eth_getLogs')
    .map(({ params: [{ fromBlock, toBlock }] }) => [Number(fromBlock), Number(toBlock)])
  return { state, requests, fetch, logRanges, methods: () => requests.map((request) => request.method) }
}

const viewOver = (node, options = {}) => createRpcChainView({ rpcUrls: { [NETWORK]: RPC_URL }, fetch: node.fetch, ...options })
const transferQuery = (overrides = {}) => ({ network: NETWORK, contract: USDC, payer: PAYER, payTo: PAY_TO, amount: AMOUNT, nonce: NONCE, ...overrides })

describe('constants against viem', () => {
  test('the hardcoded selector and topics are the ones viem derives from the signatures', () => {
    expect(AUTHORIZATION_STATE_SELECTOR).toBe(toFunctionSelector('authorizationState(address,bytes32)'))
    expect(AUTHORIZATION_USED_TOPIC).toBe(toEventSelector('AuthorizationUsed(address,bytes32)'))
    expect(TRANSFER_TOPIC).toBe(toEventSelector('Transfer(address,address,uint256)'))
    expect(AUTHORIZATION_CANCELED_TOPIC).toBe(toEventSelector('AuthorizationCanceled(address,bytes32)'))
  })

  test('the eth_call data is the ABI encoding viem produces', async () => {
    const node = createNode()

    await viewOver(node).isAuthorizationUsed({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE })

    const expected = encodeFunctionData({
      abi: parseAbi(['function authorizationState(address authorizer, bytes32 nonce) view returns (bool)']),
      functionName: 'authorizationState',
      args: [PAYER, NONCE]
    })
    const call = node.requests.find((request) => request.method === 'eth_call')
    expect(call.params[0]).toEqual({ to: USDC, data: expected })
  })
})

describe('isAuthorizationUsed', () => {
  test('reads authorizationState on the token at the confirmed block', async () => {
    const node = createNode()

    await viewOver(node).isAuthorizationUsed({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE })

    expect(node.methods()).toEqual(['eth_blockNumber', 'eth_call'])
    expect(node.requests[1].params[1]).toBe(CONFIRMED_HEX)
    expect(node.requests[0].url).toBe(RPC_URL)
  })

  test.each([
    ['0x' + '0'.repeat(63) + '1', true],
    ['0x' + '0'.repeat(64), false]
  ])('decodes %s as %s', async (stateOf, expected) => {
    const node = createNode({ stateOf })

    expect(await viewOver(node).isAuthorizationUsed({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE })).toBe(expected)
  })

  test('the confirmations option moves the block', async () => {
    const node = createNode()

    await viewOver(node, { confirmations: 5 }).isAuthorizationUsed({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE })

    expect(node.requests[1].params[1]).toBe(hex(LATEST - 5))
  })
})

describe('getConfirmedTimestamp', () => {
  test('returns the timestamp of the confirmed block in seconds', async () => {
    const node = createNode({ timestamp: 1_700_000_500 })

    expect(await viewOver(node).getConfirmedTimestamp(NETWORK)).toBe(1_700_000_500)
    expect(node.methods()).toEqual(['eth_blockNumber', 'eth_getBlockByNumber'])
    expect(node.requests[1].params[0]).toBe(CONFIRMED_HEX)
  })

  test('never goes below the genesis block', async () => {
    const node = createNode({ latest: 1 })

    await viewOver(node).getConfirmedTimestamp(NETWORK)

    expect(node.requests[1].params[0]).toBe('0x0')
  })
})

describe('confirmed block across calls', () => {
  test('a node that answers an older head does not move the confirmed block back', async () => {
    const node = createNode()
    const view = viewOver(node)

    await view.getConfirmedTimestamp(NETWORK)
    node.state.latest -= 2
    await view.isAuthorizationUsed({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE })

    expect(node.requests.find((request) => request.method === 'eth_call').params[1]).toBe(CONFIRMED_HEX)
  })
})

describe('findTransfer by nonce', () => {
  test('finds the tx through the AuthorizationUsed log and confirms the matching transfer', async () => {
    const node = createNode()

    const result = await viewOver(node).findTransfer(transferQuery())

    expect(result).toEqual({ matches: true, txHash: TX_HASH })
    expect(node.methods()).toEqual(['eth_blockNumber', 'eth_getLogs', 'eth_getTransactionReceipt'])
    expect(node.requests[1].params[0]).toEqual({
      address: USDC,
      topics: [[AUTHORIZATION_USED_TOPIC, AUTHORIZATION_CANCELED_TOPIC], topicOf(PAYER), NONCE],
      fromBlock: hex(CONFIRMED - 199),
      toBlock: CONFIRMED_HEX
    })
    expect(node.requests[2].params).toEqual([TX_HASH])
  })

  test('searches pages of 200 blocks from the newest and stops at the page with the log', async () => {
    const node = createNode({ logs: logsAt(500) })

    expect(await viewOver(node).findTransfer(transferQuery())).toEqual({ matches: true, txHash: TX_HASH })
    expect(node.logRanges()).toEqual([[799, 998], [599, 798], [399, 598]])
  })

  test('stops at lookbackBlocks without a page below it', async () => {
    const node = createNode({ logs: [] })

    expect(await viewOver(node, { lookbackBlocks: 450 }).findTransfer(transferQuery())).toEqual({ matches: false })
    expect(node.logRanges()).toEqual([[799, 998], [599, 798], [548, 598]])
  })

  test('never searches below block 0', async () => {
    const node = createNode({ latest: 300, logs: [] })

    await viewOver(node).findTransfer(transferQuery())

    expect(node.logRanges()).toEqual([[99, 298], [0, 98]])
  })

  test('a bigger logPageBlocks searches in fewer requests', async () => {
    const node = createNode({ logs: [] })

    await viewOver(node, { logPageBlocks: 1000 }).findTransfer(transferQuery())

    expect(node.logRanges()).toEqual([[0, 998]])
  })

  test('a canceled authorization is reported with its tx and no receipt read', async () => {
    const node = createNode({ logs: [canceledLog()] })

    expect(await viewOver(node).findTransfer(transferQuery())).toEqual({ matches: false, canceled: true, txHash: TX_HASH })
    expect(node.methods()).not.toContain('eth_getTransactionReceipt')
  })

  test('every read of one call uses the same confirmed block', async () => {
    const node = createNode()
    const fetchAdvancing = async (url, init) => {
      const response = await node.fetch(url, init)
      if (JSON.parse(init.body).method === 'eth_blockNumber') node.state.latest += 10
      return response
    }

    await viewOver({ fetch: fetchAdvancing }).findTransfer(transferQuery())

    expect(node.requests.filter((request) => request.method === 'eth_blockNumber')).toHaveLength(1)
    expect(node.requests[1].params[0].toBlock).toBe(CONFIRMED_HEX)
  })

  test('no AuthorizationUsed log means no match and no receipt read', async () => {
    const node = createNode({ logs: [] })

    expect(await viewOver(node).findTransfer(transferQuery())).toEqual({ matches: false })
    expect(node.methods()).not.toContain('eth_getTransactionReceipt')
  })
})

describe('findTransfer by txHash', () => {
  test('reads the receipt of the given tx and does not search logs', async () => {
    const node = createNode()

    const result = await viewOver(node).findTransfer(transferQuery({ txHash: TX_HASH }))

    expect(result).toEqual({ matches: true, txHash: TX_HASH })
    expect(node.methods()).toEqual(['eth_blockNumber', 'eth_getTransactionReceipt'])
  })

  test('a receipt that does not exist yet is no match', async () => {
    const node = createNode({ receipt: null })

    expect(await viewOver(node).findTransfer(transferQuery({ txHash: TX_HASH }))).toEqual({ matches: false, txHash: TX_HASH })
  })

  test('a receipt in a block newer than the confirmed one is no match', async () => {
    const node = createNode({ receipt: receiptOf({ blockNumber: CONFIRMED + 1 }) })

    expect((await viewOver(node).findTransfer(transferQuery({ txHash: TX_HASH }))).matches).toBe(false)
  })
})

describe('what counts as a matching transfer', () => {
  const cases = {
    'a failed tx': { receipt: receiptOf({ status: '0x0' }) },
    'no Transfer log': { receipt: receiptOf({ logs: [usedLog()] }) },
    'another payer': { receipt: receiptOf({ logs: [transferLog({ from: OTHER })] }) },
    'another recipient': { receipt: receiptOf({ logs: [transferLog({ to: OTHER })] }) },
    'a smaller amount': { receipt: receiptOf({ logs: [transferLog({ amount: AMOUNT - 1n })] }) },
    'a bigger amount': { receipt: receiptOf({ logs: [transferLog({ amount: AMOUNT + 1n })] }) },
    'a Transfer of another contract': { receipt: receiptOf({ logs: [transferLog({ address: OTHER })] }) }
  }

  test.each(Object.keys(cases))('%s is no match', async (name) => {
    const node = createNode(cases[name])

    expect(await viewOver(node).findTransfer(transferQuery())).toEqual({ matches: false, txHash: TX_HASH })
  })

  test('the addresses compare without regard to case', async () => {
    const node = createNode()

    const result = await viewOver(node).findTransfer(transferQuery({ contract: USDC.toLowerCase(), payTo: PAY_TO.toUpperCase().replace('0X', '0x') }))

    expect(result.matches).toBe(true)
  })
})

describe('failures', () => {
  test('an unknown network throws without the URLs', async () => {
    const node = createNode()

    await expect(viewOver(node).getConfirmedTimestamp('eip155:1')).rejects.toThrow('No RPC URL')
  })

  test('an HTTP error throws and the message does not carry the URL', async () => {
    const view = createRpcChainView({ rpcUrls: { [NETWORK]: RPC_URL }, fetch: async () => new Response('down', { status: 503 }) })

    const error = await view.getConfirmedTimestamp(NETWORK).catch((e) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.message).not.toContain('SECRET')
    expect(error.message).not.toContain('rpc.example')
  })

  test('a JSON-RPC error throws', async () => {
    const view = createRpcChainView({
      rpcUrls: { [NETWORK]: RPC_URL },
      fetch: async (url, init) => Response.json({ jsonrpc: '2.0', id: JSON.parse(init.body).id, error: { code: -32000, message: `bad ${RPC_URL}` } })
    })

    const error = await view.isAuthorizationUsed({ network: NETWORK, contract: USDC, payer: PAYER, nonce: NONCE }).catch((e) => e)

    expect(error).toBeInstanceOf(Error)
    expect(error.message).not.toContain('SECRET')
  })

  test('a page that fails makes the whole search fail', async () => {
    const node = createNode({ logs: [] })
    let pages = 0
    const failSecondPage = async (url, init) => {
      const { id, method } = JSON.parse(init.body)
      if (method === 'eth_getLogs' && ++pages === 2) return Response.json({ jsonrpc: '2.0', id, error: { code: -32614, message: 'limited' } })
      return node.fetch(url, init)
    }

    await expect(viewOver({ fetch: failSecondPage }).findTransfer(transferQuery())).rejects.toThrow(Error)
  })

  test.each([0, -1, 1.5, '200'])('logPageBlocks %p throws INVALID_CONFIG at creation', (logPageBlocks) => {
    expect(() => viewOver(createNode(), { logPageBlocks })).toThrow(PaymentError)
  })

  test('a network failure propagates', async () => {
    const view = createRpcChainView({ rpcUrls: { [NETWORK]: RPC_URL }, fetch: async () => { throw new TypeError('fetch failed') } })

    await expect(view.getConfirmedTimestamp(NETWORK)).rejects.toThrow(TypeError)
  })

  test('every request carries a timeout signal', async () => {
    const node = createNode()

    await viewOver(node).getConfirmedTimestamp(NETWORK)

    expect(node.requests.every((request) => request.signal instanceof AbortSignal)).toBe(true)
  })
})
