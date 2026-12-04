// A1 compat spike (throwaway, not module code).
// Question: can a real WDK account sign an EIP-3009 payment, and can a policy block it?
// Offline on purpose: throwaway seed, unreachable RPC, no real funds.
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import WDK from '@tetherto/wdk'
import WalletManagerEvm from '@tetherto/wdk-wallet-evm'
import WdkPolicies, { PolicyViolationError } from '@tetherto/wdk-policies'
import { recoverTypedDataAddress } from 'viem'

// --- The payment we pretend to sign (test USDC on Base Sepolia) ---
const CHAIN_ID = 84532
const USDC = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const SELLER = '0x1111111111111111111111111111111111111111' // fake seller address
const PRICE = 20_000n // 0.02 USDC, because USDC has 6 decimals

// EIP-712 "domain": says which token contract and which chain this signature is for.
const domain = { name: 'USDC', version: '2', chainId: CHAIN_ID, verifyingContract: USDC }

// EIP-712 "types": the exact list of fields that EIP-3009 signs.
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

// Builds the full message to sign: "let SELLER take `value` from `from` in the next 5 minutes".
function buildTypedData (from, value) {
  const now = Math.floor(Date.now() / 1000)
  return {
    domain,
    types,
    primaryType: 'TransferWithAuthorization',
    message: {
      from,
      to: SELLER,
      value,
      validAfter: 0n, // valid from the beginning of time
      validBefore: BigInt(now + 300), // expires in 300 seconds
      nonce: '0x' + randomBytes(32).toString('hex') // unique id, so it can be used only once
    }
  }
}

// --- Counter: how many times the real account signed ---
// It sits BELOW the policy layer, so it only counts signatures the policy let through.
const raw = { signCalls: 0 }

class CountingWalletManager extends WalletManagerEvm {
  async getAccount (index) {
    const account = await super.getAccount(index)
    if (!account.__counted) { // wrap only once, even if getAccount runs twice
      const realSign = account.signTypedData.bind(account)
      account.signTypedData = async (typedData) => {
        raw.signCalls++
        return realSign(typedData)
      }
      account.__counted = true
    }
    return account
  }
}

// --- Builds a fresh WDK + policy + account for one test case ---
async function makeAccount (rules) {
  const seed = WDK.getRandomSeedPhrase() // random 12 words, thrown away after the run
  const wdk = new WDK(seed).registerWallet('base-sepolia', CountingWalletManager, {
    provider: 'http://127.0.0.1:1' // nothing listens here: signing must not need the network
  })
  new WdkPolicies().attach(wdk, 'base-sepolia').register({
    id: 'a1-spike', name: 'A1 spike policy', scope: 'project', rules
  })
  return wdk.getAccount('base-sepolia', 0) // governed account: policies check every call
}

// --- Two rule sets: one lets the payment through, one blocks every signature ---
const allowRules = [{
  name: 'allow-small-usdc-authorization',
  operation: 'signTypedData',
  action: 'ALLOW',
  conditions: [({ args }) => args[0].primaryType === 'TransferWithAuthorization' &&
    args[0].message.to === SELLER && args[0].message.value <= PRICE]
}]
const denyRules = [{ name: 'deny-all-signatures', operation: 'signTypedData', action: 'DENY', conditions: [] }]

// Was this signature really made by `signer` over this exact message?
async function signedBy (typedData, signature, signer) {
  const recovered = await recoverTypedDataAddress({ ...typedData, signature })
  return recovered.toLowerCase() === signer.toLowerCase()
}

// --- Case 1: policy ALLOWS -> the account must sign, and the signature must be valid ---
async function caseAllowed () {
  raw.signCalls = 0
  const account = await makeAccount(allowRules)
  const address = await account.getAddress()
  const typedData = buildTypedData(address, PRICE)
  const signature = await account.signTypedData(typedData)
  return {
    signCalls: raw.signCalls, // expected: 1
    validSignature: await signedBy(typedData, signature, address) // expected: true
  }
}

// --- Case 2: policy DENIES -> zero signatures, and the error keeps the reason ---
async function caseDenied () {
  raw.signCalls = 0
  const account = await makeAccount(denyRules)
  const typedData = buildTypedData(await account.getAddress(), PRICE)
  try {
    await account.signTypedData(typedData)
    return { signCalls: raw.signCalls, blocked: false } // should not happen
  } catch (err) {
    return {
      signCalls: raw.signCalls, // expected: 0
      blocked: err instanceof PolicyViolationError,
      policyId: err.policyId,
      ruleName: err.ruleName,
      reason: err.reason
    }
  }
}

// --- Does the account have the 3 methods the module needs (X402Account)? ---
async function checkAccountShape () {
  const account = await makeAccount(allowRules)
  const methods = ['getAddress', 'getTokenBalance', 'signTypedData']
  return Object.fromEntries(methods.map((m) => [m, typeof account[m] === 'function']))
}

// --- Run everything and print one report ---
const versionOf = (pkg) =>
  JSON.parse(readFileSync(new URL(`./node_modules/${pkg}/package.json`, import.meta.url))).version
const packages = ['@tetherto/wdk', '@tetherto/wdk-wallet', '@tetherto/wdk-wallet-evm', '@tetherto/wdk-policies', 'viem']

const report = {
  node: process.version,
  versions: Object.fromEntries(packages.map((p) => [p, versionOf(p)])),
  accountShape: await checkAccountShape(),
  allowed: await caseAllowed(),
  denied: await caseDenied()
}
console.log(JSON.stringify(report, null, 2))

const ok = Object.values(report.accountShape).every(Boolean) &&
  report.allowed.signCalls === 1 && report.allowed.validSignature &&
  report.denied.signCalls === 0 && report.denied.blocked
console.log(ok ? 'A1 OK' : 'A1 FAILED')
process.exitCode = ok ? 0 : 1
