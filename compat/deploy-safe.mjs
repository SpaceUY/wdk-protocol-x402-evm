// S1 helper (throwaway, not module code): deploys the 1-of-1 test Safe that WDK predicts for SAFE_OWNER_SEED_PHRASE.
// It sends the exact factory call that wdk-wallet-evm-erc-4337 puts in its ERC-6492 signatures, from the owner EOA,
// so the Safe lands at the address the WDK account already uses and needs no bundler.
// Without --deploy it only reads the network and prints what it would do.
import WalletManagerEvm from '@tetherto/wdk-wallet-evm'
import WalletManagerEvmErc4337, { WalletAccountReadOnlyEvmErc4337 } from '@tetherto/wdk-wallet-evm-erc-4337'
import { createPublicClient, formatEther, http, parseAbi, parseErc6492Signature } from 'viem'
import { baseSepolia } from 'viem/chains'

const RPC_URL = process.env.RPC_URL ?? 'https://sepolia.base.org'
const SEED = process.env.SAFE_OWNER_SEED_PHRASE
if (!SEED) throw new Error('SAFE_OWNER_SEED_PHRASE is required')
const DEPLOY = process.argv.includes('--deploy')

// Same Safe config as safe-sign.mjs: it decides the predicted address.
const config = { chainId: baseSepolia.id, provider: RPC_URL, bundlerUrl: 'http://127.0.0.1:1', safeModulesVersion: '0.3.0', useNativeCoins: true }
const chain = createPublicClient({ chain: baseSepolia, transport: http(RPC_URL) })

const ownerWallet = new WalletManagerEvm(SEED, { provider: RPC_URL })
const safeWallet = new WalletManagerEvmErc4337(SEED, config)
try {
  const ownerAccount = await ownerWallet.getAccount(0)
  const owner = await ownerAccount.getAddress()
  const safeAccount = await safeWallet.getAccount(0)
  const safe = await safeAccount.getAddress()
  if (safe !== WalletAccountReadOnlyEvmErc4337.predictSafeAddress(owner, config)) throw new Error('The account address is not the predicted Safe')

  const deployed = (await chain.getCode({ address: safe }) ?? '0x') !== '0x'
  console.log(`owner (pays the gas): ${owner}`)
  console.log(`predicted Safe:       ${safe}`)
  console.log(`Safe deployed:        ${deployed}`)
  if (deployed) {
    await printSafe(safe, owner)
  } else {
    // While the Safe is not deployed, WDK wraps its signatures in ERC-6492 with the factory call that deploys it.
    const probe = await safeAccount.signTypedData({
      domain: { name: 'S1 deploy probe', version: '1', chainId: baseSepolia.id },
      types: { Probe: [{ name: 'note', type: 'string' }] },
      message: { note: 'read the factory call, never submitted' }
    })
    const { address: factory, data } = parseErc6492Signature(probe)
    const tx = { to: factory, data, value: 0n }

    // The factory returns the address it would create: it must be the predicted Safe.
    const { data: created } = await chain.call({ account: owner, ...tx })
    if (`0x${created.slice(26)}`.toLowerCase() !== safe.toLowerCase()) throw new Error(`The factory would create ${created}, not ${safe}`)

    const gas = await chain.estimateGas({ account: owner, ...tx })
    const { maxFeePerGas } = await chain.estimateFeesPerGas()
    const needed = gas * maxFeePerGas
    const balance = await chain.getBalance({ address: owner })
    console.log(`factory:              ${factory}`)
    console.log(`gas estimate:         ${gas} (max cost ${formatEther(needed)} ETH)`)
    console.log(`owner ETH balance:    ${formatEther(balance)}`)

    if (DEPLOY) {
      if (balance < needed) throw new Error('The owner has not enough Base Sepolia ETH for the deployment')
      const { hash } = await ownerAccount.sendTransaction(tx)
      console.log(`deployment tx:        ${hash}`)
      const receipt = await chain.waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('The deployment transaction reverted')
      await printSafe(safe, owner)
    } else {
      console.log('dry run: nothing sent. Run again with --deploy to deploy.')
    }
  }
} finally {
  safeWallet.dispose()
  ownerWallet.dispose()
}

async function printSafe (safe, owner) {
  const abi = parseAbi(['function getOwners() view returns (address[])', 'function getThreshold() view returns (uint256)', 'function VERSION() view returns (string)'])
  const read = (functionName) => chain.readContract({ address: safe, abi, functionName })
  const [owners, threshold, version] = await Promise.all([read('getOwners'), read('getThreshold'), read('VERSION')])
  // ERC-1271 goes through the fallback handler, stored at this fixed slot of every Safe.
  const slot = await chain.getStorageAt({ address: safe, slot: '0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5' })
  const oneOfOne = owners.length === 1 && owners[0].toLowerCase() === owner.toLowerCase() && threshold === 1n
  console.log(`Safe ${version}, owners ${owners.join(', ')}, threshold ${threshold}, fallback handler 0x${slot.slice(26)}`)
  if (!oneOfOne) throw new Error('The Safe is not a 1-of-1 of this owner')
}
