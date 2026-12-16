// Owner: Dev 2 (B5). Consumed by: reconcile (Dev 2) and the app, which passes it to createX402Client as `chain`.

import { sameAddress } from '../common.js'
import { PaymentError } from '../errors.js'

/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').NetworkId} NetworkId */

// Checked against viem in tests/rpc-chain-view.test.js.
export const AUTHORIZATION_STATE_SELECTOR = '0xe94a0102' // authorizationState(address,bytes32)
export const AUTHORIZATION_USED_TOPIC = '0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5' // AuthorizationUsed(address,bytes32)
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // Transfer(address,address,uint256)
export const AUTHORIZATION_CANCELED_TOPIC = '0x1cdd46ff242716cdaa72d159d339a485b3438398348d68f09d7c8c0a59353d81' // AuthorizationCanceled(address,bytes32)

const REQUEST_TIMEOUT_MS = 10_000
// shortcut: searches only the last 50_000 blocks (about 2.8 hours on Base, 0.2 s blocks); raise `lookbackBlocks` if older payments must be reconciled.
const DEFAULT_LOOKBACK_BLOCKS = 50_000
// The public Base RPC refuses eth_getLogs ranges above 200 blocks.
const DEFAULT_LOG_PAGE_BLOCKS = 200

/** @param {string} address 20-byte address as a 32-byte topic or call word. */
const word = (address) => address.toLowerCase().replace(/^0x/, '').padStart(64, '0')
/** @param {number | bigint} value */
const toHex = (value) => '0x' + value.toString(16)
/** The 20 address bytes of a 32-byte topic. */
const addressOfTopic = (topic) => '0x' + topic.slice(-40)

/**
 * ChainView over JSON-RPC with the global fetch. Every read of one call uses the same confirmed block: latest minus `confirmations`, never lower than one already used on that network.
 * The log search covers the last `lookbackBlocks` blocks, newest first, in pages of `logPageBlocks`: an older authorization is not found and stays pending.
 * @param {{ rpcUrls: Record<NetworkId, string>, confirmations?: number, lookbackBlocks?: number, logPageBlocks?: number, fetch?: typeof fetch }} config
 * @returns {ChainView}
 */
export function createRpcChainView ({ rpcUrls, confirmations = 2, lookbackBlocks = DEFAULT_LOOKBACK_BLOCKS, logPageBlocks = DEFAULT_LOG_PAGE_BLOCKS, fetch: injected }) {
  // A page of 0 blocks would never reach the end of the search.
  if (!Number.isSafeInteger(logPageBlocks) || logPageBlocks < 1) {
    throw new PaymentError('INVALID_CONFIG', 'logPageBlocks must be a whole number of blocks above 0')
  }
  const doFetch = injected ?? ((input, init) => globalThis.fetch(input, init))
  let nextId = 1

  // Errors never carry the URL: it can hold an API key.
  async function rpc (network, method, params) {
    const url = rpcUrls[network]
    if (!url) throw new Error('No RPC URL for the network')
    const response = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
    if (!response.ok) throw new Error(`RPC HTTP status ${response.status}`)
    const body = await response.json()
    if (body.error) throw new Error(`RPC error ${body.error.code}`)
    return body.result
  }

  // Highest confirmed block used per network: a backend that is behind must not move the reads back.
  const highest = new Map()

  /** @param {NetworkId} network */
  async function confirmedBlock (network) {
    const latest = BigInt(await rpc(network, 'eth_blockNumber', []))
    const confirmed = latest - BigInt(confirmations)
    const floor = highest.get(network) ?? 0n
    const block = confirmed > floor ? confirmed : floor
    highest.set(network, block)
    return block
  }

  /** First AuthorizationUsed or AuthorizationCanceled log of the nonce, newest page first. Both events never exist for one nonce. */
  async function findAuthorizationLog ({ network, contract, payer, nonce }, block) {
    const floor = block > BigInt(lookbackBlocks) ? block - BigInt(lookbackBlocks) : 0n
    const page = BigInt(logPageBlocks)
    for (let to = block; to >= floor; to -= page) {
      const from = to - page + 1n > floor ? to - page + 1n : floor
      const [log] = await rpc(network, 'eth_getLogs', [{
        address: contract,
        topics: [[AUTHORIZATION_USED_TOPIC, AUTHORIZATION_CANCELED_TOPIC], '0x' + word(payer), nonce],
        fromBlock: toHex(from),
        toBlock: toHex(to)
      }])
      if (log) return log
    }
  }

  return {
    async isAuthorizationUsed ({ network, contract, payer, nonce }) {
      const block = await confirmedBlock(network)
      const data = AUTHORIZATION_STATE_SELECTOR + word(payer) + nonce.slice(2)
      const result = await rpc(network, 'eth_call', [{ to: contract, data }, toHex(block)])
      return BigInt(result) !== 0n
    },

    async findTransfer ({ network, contract, payer, payTo, amount, nonce, txHash }) {
      const block = await confirmedBlock(network)
      let hash = txHash
      if (!hash) {
        const log = await findAuthorizationLog({ network, contract, payer, nonce }, block)
        if (!log) return { matches: false }
        if (log.topics[0] === AUTHORIZATION_CANCELED_TOPIC) return { matches: false, canceled: true, txHash: log.transactionHash }
        hash = log.transactionHash
      }

      const receipt = await rpc(network, 'eth_getTransactionReceipt', [hash])
      if (!receipt || BigInt(receipt.blockNumber) > block || BigInt(receipt.status) !== 1n) return { matches: false, txHash: hash }
      const matches = receipt.logs.some((log) =>
        sameAddress(log.address, contract) &&
        log.topics[0] === TRANSFER_TOPIC &&
        log.topics.length === 3 &&
        sameAddress(addressOfTopic(log.topics[1]), payer) &&
        sameAddress(addressOfTopic(log.topics[2]), payTo) &&
        BigInt(log.data) === amount
      )
      return { matches, txHash: hash }
    },

    async getConfirmedTimestamp (network) {
      const block = await rpc(network, 'eth_getBlockByNumber', [toHex(await confirmedBlock(network)), false])
      return Number(BigInt(block.timestamp))
    }
  }
}
