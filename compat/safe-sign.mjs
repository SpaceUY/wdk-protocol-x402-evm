// S1 compat spike (throwaway, not module code).
// Question: can a WDK Safe account (wdk-wallet-evm-erc-4337) sign an EIP-3009 payment as the Safe,
// does USDC accept it through ERC-1271, and does a policy block it before the owner's signer runs?
// Reads Base Sepolia through a public RPC, never sends a transaction.
// Without env vars it uses a throwaway seed (its Safe is not deployed). With SAFE_ADDRESS and SAFE_OWNER_SEED_PHRASE
// it signs for that deployed Safe and simulates the USDC transfer with eth_call.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import WDK from '@tetherto/wdk'
import WalletManagerEvmErc4337 from '@tetherto/wdk-wallet-evm-erc-4337'
import { SeedSignerEvm } from '@tetherto/wdk-wallet-evm/signers'
import WdkPolicies, { PolicyViolationError } from '@tetherto/wdk-policies'
import { createPublicClient, hashTypedData, http, isErc6492Signature, parseAbi, parseErc6492Signature, recoverTypedDataAddress } from 'viem'
import { baseSepolia } from 'viem/chains'

const RPC_URL = process.env.RPC_URL ?? 'https://sepolia.base.org'
const SAFE_ADDRESS = process.env.SAFE_ADDRESS
const SEED = process.env.SAFE_OWNER_SEED_PHRASE ?? WDK.getRandomSeedPhrase()
const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const SELLER = '0x1111111111111111111111111111111111111111'
const PRICE = 20_000n

const chain = createPublicClient({ chain: baseSepolia, transport: http(RPC_URL) })

const domain = { name: 'USDC', version: '2', chainId: baseSepolia.id, verifyingContract: USDC }
const types = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' },
    { name: 'to', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' },
    { name: 'validBefore', type: 'uint256' },
    { name: 'nonce', type: 'bytes32' }
  ]
}

const buildTypedData = (from) => ({
  domain,
  types,
  primaryType: 'TransferWithAuthorization',
  message: {
    from,
    to: SELLER,
    value: PRICE,
    validAfter: 0n,
    validBefore: BigInt(Math.floor(Date.now() / 1000) + 300),
    nonce: '0x' + randomBytes(32).toString('hex')
  }
})

// Counted at the owner's key: every account derived from the seed signs through SeedSignerEvm.
const owner = { signCalls: 0, address: undefined }
const realSign = SeedSignerEvm.prototype.signTypedData
SeedSignerEvm.prototype.signTypedData = async function (typedData) {
  owner.signCalls++
  owner.address = await this.getAddress()
  return realSign.call(this, typedData)
}

async function makeAccount (rules) {
  const wdk = new WDK(SEED).registerWallet('base-sepolia', WalletManagerEvmErc4337, {
    chainId: baseSepolia.id,
    provider: RPC_URL,
    // Signing never calls the bundler: an unreachable URL proves it.
    bundlerUrl: 'http://127.0.0.1:1',
    safeModulesVersion: '0.3.0',
    useNativeCoins: true,
    ...(SAFE_ADDRESS && { safeAddresses: { "0'/0/0": SAFE_ADDRESS } })
  })
  new WdkPolicies().attach(wdk, 'base-sepolia').register({ id: 's1-spike', name: 'S1 spike policy', scope: 'project', rules })
  return wdk.getAccount('base-sepolia', 0)
}

const allowRules = [{
  name: 'allow-small-usdc-authorization',
  operation: 'signTypedData',
  action: 'ALLOW',
  conditions: [({ args }) => args[0].primaryType === 'TransferWithAuthorization' && args[0].message.value <= PRICE]
}]
const denyRules = [{ name: 'deny-all-signatures', operation: 'signTypedData', action: 'DENY', conditions: [] }]

// The owner signs SafeMessage(bytes message) over the EIP-712 hash, in the Safe's own domain.
async function ownerSignedSafeMessage (typedData, signature, safe) {
  const recovered = await recoverTypedDataAddress({
    domain: { chainId: baseSepolia.id, verifyingContract: safe },
    types: { SafeMessage: [{ name: 'message', type: 'bytes' }] },
    primaryType: 'SafeMessage',
    message: { message: hashTypedData(typedData) },
    signature
  })
  return recovered.toLowerCase() === owner.address.toLowerCase()
}

async function onChainChecks (typedData, signature, safe) {
  const isValid = await chain.readContract({
    address: safe,
    abi: parseAbi(['function isValidSignature(bytes32, bytes) view returns (bytes4)']),
    functionName: 'isValidSignature',
    args: [hashTypedData(typedData), signature]
  }).catch((error) => error.shortMessage)
  const balance = await chain.readContract({ address: USDC, abi: parseAbi(['function balanceOf(address) view returns (uint256)']), functionName: 'balanceOf', args: [safe] })
  // Same call the facilitator settles with a 65-byte signature: the v,r,s overload.
  const { message: m } = typedData
  const sig = signature.slice(2)
  const transfer = await chain.simulateContract({
    address: USDC,
    abi: parseAbi(['function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)']),
    functionName: 'transferWithAuthorization',
    args: [m.from, m.to, m.value, m.validAfter, m.validBefore, m.nonce, parseInt(sig.slice(128, 130), 16), `0x${sig.slice(0, 64)}`, `0x${sig.slice(64, 128)}`],
    account: SELLER
  }).then(() => 'ok', (error) => error.shortMessage)
  return { isValidSignature: isValid, safeUsdcBalance: String(balance), simulatedTransfer: transfer }
}

async function caseAllowed () {
  owner.signCalls = 0
  const account = await makeAccount(allowRules)
  const safe = await account.getAddress()
  const deployed = (await chain.getCode({ address: safe }) ?? '0x') !== '0x'
  const typedData = buildTypedData(safe)
  const signature = await account.signTypedData(typedData)
  const wrapped = isErc6492Signature(signature)
  const inner = wrapped ? parseErc6492Signature(signature).signature : signature
  return {
    safeIsNotOwner: safe.toLowerCase() !== owner.address.toLowerCase(),
    deployed,
    signCalls: owner.signCalls,
    signatureBytes: (signature.length - 2) / 2,
    erc6492Wrapped: wrapped,
    ownerSignedSafeMessage: await ownerSignedSafeMessage(typedData, inner, safe),
    ...(deployed && await onChainChecks(typedData, signature, safe))
  }
}

async function caseDenied () {
  owner.signCalls = 0
  const account = await makeAccount(denyRules)
  try {
    await account.signTypedData(buildTypedData(await account.getAddress()))
    return { signCalls: owner.signCalls, blocked: false }
  } catch (error) {
    return { signCalls: owner.signCalls, blocked: error instanceof PolicyViolationError, ruleName: error.ruleName }
  }
}

async function checkAccountShape () {
  const account = await makeAccount(allowRules)
  return Object.fromEntries(['getAddress', 'getTokenBalance', 'signTypedData'].map((m) => [m, typeof account[m] === 'function']))
}

const versionOf = (pkg) => JSON.parse(readFileSync(new URL(`./node_modules/${pkg}/package.json`, import.meta.url))).version
const packages = ['@tetherto/wdk', '@tetherto/wdk-wallet', '@tetherto/wdk-wallet-evm', '@tetherto/wdk-wallet-evm-erc-4337', '@tetherto/wdk-policies', 'viem']

const report = {
  node: process.version,
  versions: Object.fromEntries(packages.map((p) => [p, versionOf(p)])),
  safe: SAFE_ADDRESS ? 'given' : 'throwaway seed, predicted',
  accountShape: await checkAccountShape(),
  allowed: await caseAllowed(),
  denied: await caseDenied()
}
console.log(JSON.stringify(report, null, 2))

const { allowed, denied } = report
const ok = Object.values(report.accountShape).every(Boolean) &&
  allowed.safeIsNotOwner && allowed.signCalls === 1 && allowed.ownerSignedSafeMessage &&
  allowed.erc6492Wrapped === !allowed.deployed &&
  (!allowed.deployed || (allowed.signatureBytes === 65 && allowed.isValidSignature === '0x1626ba7e' && allowed.simulatedTransfer === 'ok')) &&
  denied.signCalls === 0 && denied.blocked
console.log(ok ? 'S1 OK' : 'S1 FAILED')
process.exitCode = ok ? 0 : 1
