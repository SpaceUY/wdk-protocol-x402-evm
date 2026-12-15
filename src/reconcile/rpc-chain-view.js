// Owner: Dev 2 (B5). Consumed by: reconcile (Dev 2) and the app, which passes it to createX402Client as `chain`.

import { sameAddress } from '../common.js'

/** @typedef {import('../types.js').ChainView} ChainView */
/** @typedef {import('../types.js').NetworkId} NetworkId */

// Checked against viem in tests/rpc-chain-view.test.js.
export const AUTHORIZATION_STATE_SELECTOR = '0xe94a0102' // authorizationState(address,bytes32)
export const AUTHORIZATION_USED_TOPIC = '0x98de503528ee59b575ef0c0a2576a82497bfc029a5685b209e9ec333479b10a5' // AuthorizationUsed(address,bytes32)
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' // Transfer(address,address,uint256)

const REQUEST_TIMEOUT_MS = 10_000
// shortcut: searches only the last 50_000 blocks (about a day on Base), because public RPCs often refuse a range from block 0; raise `lookbackBlocks` if older payments must be reconciled.
const DEFAULT_LOOKBACK_BLOCKS = 50_000

/** @param {string} address 20-byte address as a 32-byte topic or call word. */
const word = (address) => address.toLowerCase().replace(/^0x/, '').padStart(64, '0')
/** @param {number | bigint} value */
const toHex = (value) => '0x' + value.toString(16)
/** The 20 address bytes of a 32-byte topic. */
const addressOfTopic = (topic) => '0x' + topic.slice(-40)

/**
 * ChainView over JSON-RPC with the global fetch. Every read of one call uses the same confirmed block: latest minus `confirmations`, never lower than one already used on that network.
 * The log search covers the last `lookbackBlocks` blocks: an older authorization is not found and stays pending.
 * @param {{ rpcUrls: Record<NetworkId, string>, confirmations?: number, lookbackBlocks?: number, fetch?: typeof fetch }} config
 * @returns {ChainView}
 */
export function createRpcChainView ({ rpcUrls, confirmations = 2, lookbackBlocks = DEFAULT_LOOKBACK_BLOCKS, fetch: injected }) {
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
        const fromBlock = block > BigInt(lookbackBlocks) ? block - BigInt(lookbackBlocks) : 0n
        const logs = await rpc(network, 'eth_getLogs', [{
          address: contract,
          topics: [AUTHORIZATION_USED_TOPIC, '0x' + word(payer), nonce],
          fromBlock: toHex(fromBlock),
          toBlock: toHex(block)
        }])
        hash = logs[0]?.transactionHash
        if (!hash) return { matches: false }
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
