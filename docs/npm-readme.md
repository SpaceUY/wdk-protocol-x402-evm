# @space-uy/wdk-protocol-x402-evm

x402 buyer module for [WDK](https://docs.wdk.tether.io/sdk/core-module/) wallets. Pay for APIs that charge per call, inside limits your app defines, decided **before** any signature exists.

Built by [SpaceDev](https://github.com/SpaceUY). Testnet and test wallets only. This is not an official Tether package.

- [@space-uy/wdk-protocol-x402-evm](#space-uywdk-protocol-x402-evm)
  - [What it is](#what-it-is)
  - [Install](#install)
  - [Quick start](#quick-start)
    - [1. An account](#1-an-account)
    - [2. The client](#2-the-client)
    - [3. Pay for a call](#3-pay-for-a-call)
  - [Configuration](#configuration)
  - [Payment ids and retries](#payment-ids-and-retries)
  - [Results and errors](#results-and-errors)
  - [Uncertain payments and `reconcile`](#uncertain-payments-and-reconcile)
  - [The spend store](#the-spend-store)
  - [Assets and networks](#assets-and-networks)
  - [Events](#events)
  - [Native entry (WDK Core)](#native-entry-wdk-core)
  - [Try it on Base Sepolia](#try-it-on-base-sepolia)
  - [Limitations](#limitations)
  - [License](#license)

## What it is

[x402](https://github.com/x402-foundation/x402) lets a wallet pay for an API inside the web request: the provider answers `402 Payment Required` with its price, the client asks again with a signed authorization (EIP-3009 `transferWithAuthorization`) in the `PAYMENT-SIGNATURE` header, and the provider's facilitator settles it on chain. The buyer does not send the transaction, so it needs no gas.

An app or agent that signs automatically can overpay, pay the wrong recipient, pay twice for the same resource, or lose the response after signing and not know whether the charge went through. The protocol does not settle those questions; the buyer does. This module answers them in one place, with one call: `client.fetch(url, { paymentId })`.

| | |
|---|---|
| **Limits before signing** | Allowed origins and recipients, a cap per payment, a maximum validity and a daily budget per asset. A rejected payment leaves no signature and no spent budget. |
| **One signature per payment** | The budget is reserved first and the account signs once per `paymentId`. Retrying with the same `paymentId` and store returns what was already recorded. |
| **Recovery** | A lost response or a timeout leaves the payment `pending`; `payments.reconcile` closes it later with on-chain evidence (nonce, transfer, expiry). |
| **Network choice** | With several networks configured, it picks the first one with free balance (balance minus reservations). |
| **WDK policies** | Registered in WDK Core, the payment is governed like a swap or a bridge: both the intent (`authorizePayment`) and the signature (`signTypedData`). See [Native entry](#native-entry-wdk-core). |

Scope: x402 v2 buyer payments for EVM `GET` requests, `exact` scheme with EIP-3009. Redirects are not followed: a redirect on the first request makes `client.fetch` throw, and one on the paid request leaves the payment `pending`.

## Install

```bash
npm install @space-uy/wdk-protocol-x402-evm
```

JavaScript ESM with JSDoc; the TypeScript types are generated and included. Node `^22.21` or `>=24.9` (the requirement comes from `bare-module-lexer`, a dependency of the WDK packages; this package does not set `engines`). The only dependency is `@x402/core` (pinned to `2.33.0`). The examples below also use [`viem`](https://viem.sh) for the stand-in account; it is not a dependency of this package.

## Quick start

The client needs five things: **an account** that can sign, **rules**, a **budget with a store**, a **chain view** to close uncertain payments, and the list of **assets** it may pay with.

### 1. An account

The module asks the account for three methods, nothing more. With a WDK account these come from `wdk.getAccount(...)`; any other wallet can provide them. A stand-in on `viem`, for tests with a throwaway key:

```js
import { createPublicClient, erc20Abi, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

function createAccount (privateKey, rpcUrl) {
  const account = privateKeyToAccount(privateKey)
  const rpc = createPublicClient({ transport: http(rpcUrl) })
  return {
    getAddress: async () => account.address,
    getTokenBalance: (token) => rpc.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }),
    signTypedData: (typedData) => account.signTypedData(typedData) // EIP-712
  }
}
```

`getTokenBalance(token)` returns a `bigint` in minimum units. The private key (or seed) always comes from an environment variable, never from code.

A deployed Safe can pay too, from its own address and balance. The Safe account of `@tetherto/wdk-wallet-evm-erc-4337` (tested with `1.0.0-beta.30`) has the three methods: its owner signs for the Safe (ERC-1271), and signing needs no bundler.

```js
import WalletManagerEvmErc4337 from '@tetherto/wdk-wallet-evm-erc-4337'

const wallet = new WalletManagerEvmErc4337(process.env.SAFE_OWNER_SEED_PHRASE, {
  chainId: 84532,
  provider: process.env.RPC_URL,
  safeModulesVersion: '0.3.0',
  safeAddresses: { "0'/0/0": process.env.SAFE_ADDRESS }
})
const account = await wallet.getAccount(0) // getAddress() is the Safe
```

### 2. The client

```js
import { ASSET_CATALOG, createMemorySpendStore, createRpcChainView, createX402Client } from '@space-uy/wdk-protocol-x402-evm'

const network = 'eip155:84532' // Base Sepolia
const account = createAccount(process.env.BUYER_PRIVATE_KEY, process.env.RPC_URL)

const client = createX402Client({
  networks: [{ network, getAccount: async () => account }],
  assets: ASSET_CATALOG,
  rules: {
    allowedOrigins: ['https://api.example.com'], // scheme://host[:port], lowercase, no path
    allowedRecipients: ['0xSellerAddress...'],   // who may receive the money
    maxPerPayment: { USDC: 20_000n },            // 0.02 USDC, in minimum units
    maxValiditySeconds: 300                      // longest authorization it will sign
  },
  budget: { id: 'my-agent', dailyLimits: { USDC: 50_000n }, store: createMemorySpendStore() },
  chain: createRpcChainView({ rpcUrls: { [network]: process.env.RPC_URL } }),
  onPaymentEvent: (event) => console.log(event.type, event.paymentId)
})
```

### 3. Pay for a call

```js
const result = await client.fetch('https://api.example.com/report', { paymentId: 'report-2026-12-14' })

switch (result.status) {
  case 'settled': {
    console.log('paid', result.payment.amount, result.payment.assetId, result.txHash)
    const report = await result.response?.json() // the seller's answer, when this call did the paying
    break
  }
  case 'free': console.log('no payment required', result.response.status); break
  case 'rejected': console.log('not paid:', result.error.code); break   // nothing was signed
  case 'pending': console.log('may have been paid:', result.reason); break // reconcile before paying again
  case 'released': console.log('not paid, closed by', result.evidence.kind); break
}
```

Amounts are `bigint` in minimum units (6 decimals for USDC: `20_000n` is 0.02), never `number`.

## Configuration

`createX402Client(config)`:

| Option | Required | What it is |
|---|---|---|
| `networks` | yes | `[{ network, getAccount }]`, in order of preference. `network` is a CAIP-2 id such as `'eip155:84532'`. `getAccount()` resolves to the account of step 1. |
| `assets` | yes | The tokens it may pay with: an array of `AssetInfo`. `ASSET_CATALOG` has USDC on Base Sepolia. See [Assets and networks](#assets-and-networks). |
| `rules.allowedOrigins` | yes | An array of origins the app may pay, written exactly as `new URL(url).origin` (lowercase, no path, no trailing slash). Anything else throws at creation, so a typo cannot silently deny every payment. `client.fetch` checks the origin of the parsed URL before the first request (an origin outside the list returns `rejected` with `ORIGIN_NOT_ALLOWED`, free resources included) and sends both requests to its normalized form (`new URL(url).href`). |
| `rules.allowedRecipients` | yes | An array of `0x` addresses (40 hex) that may receive the money (`payTo` of the offer). Anything else throws `INVALID_CONFIG` at creation. An empty array pays no one. |
| `rules.maxPerPayment` | yes | Cap per payment, by logical asset: `{ USDC: 20_000n }`. A `bigint` of 0 or more; anything else throws `INVALID_CONFIG` at creation. |
| `rules.maxValiditySeconds` | yes | Longest authorization the module will sign. An offer that asks for more is rejected with `AUTHORIZATION_TOO_LONG`. |
| `budget.id` | yes | A stable name for the scope of this budget (an agent, a user, a client). Payments and budget are tracked per `budget.id`. |
| `budget.dailyLimits` | yes | Maximum spend per logical asset per **UTC day**, reservations included. A `bigint` of 0 or more; anything else throws `INVALID_CONFIG` at creation. |
| `budget.store` | yes | Where payments are saved: a [`SpendStore`](#the-spend-store). |
| `chain` | yes | Read-only chain access, used by `payments.reconcile` to close uncertain payments and to verify settlements (balances come from the account). `createRpcChainView({ rpcUrls, confirmations = 2, lookbackBlocks = 50_000, logPageBlocks = 200, fetch })` works over JSON-RPC; `logPageBlocks` must be a whole number above 0. |
| `onPaymentEvent` | no | Called for each state change, see [Events](#events). |
| `requestTimeoutMs` | no | Limit for each request to the seller, body included. Default 60 seconds. |
| `fetch` | no | A `fetch` implementation. Defaults to the global one. |
| `authorizer` | no | Who decides whether to sign. Defaults to the module's own; the [native entry](#native-entry-wdk-core) passes `createNativeAuthorizer(...)`. |

Every limit is checked **before** the account is asked to sign, so a denial never produces a signature.

## Payment ids and retries

`paymentId` is a string you choose for each purchase: it is the idempotency key, together with `budget.id`.

- Calling `client.fetch` again with the **same `paymentId` and the same request** does not sign again: it returns what the store already has (`settled`, `pending`, `rejected`...).
- Using the same `paymentId` for a **different request** gives `PAYMENT_ID_CONFLICT`.
- A request that was rejected before signing can be tried again with a **new** `paymentId`.
- Pick ids that survive a restart (for example one per job or per user action), and keep the store persistent, or a restart forgets what was paid.

## Results and errors

`client.fetch` and `client.payments.reconcile` resolve to one of:

| Status | Meaning | Fields |
|---|---|---|
| `settled` | From `client.fetch`: the seller's receipt reports success for this network and payer (not looked up on chain), with a `txHash` of `0x` and 64 hex or none; any other `txHash` leaves it `pending`. Its evidence has `source: 'seller'`. From `payments.reconcile`: the chain shows the authorization used and a matching transfer, with `source: 'chain'`. | `paymentId`, `payment`, `txHash`, `response` (the seller's answer, only when this call did the paying) |
| `rejected` | Rejected before signing. Nothing was signed or spent. | `paymentId`, `error` (a `PaymentError` with a `code`) |
| `pending` | The money may have moved. Do not pay again: [reconcile](#uncertain-payments-and-reconcile). | `paymentId`, `reason` |
| `released` | The reservation was released, with the evidence that closed it. If the payer canceled the authorization on chain, it is released once it expires, with `detail: 'canceled_by_payer'` and the cancel's `txHash`. | `paymentId`, `evidence` |
| `free` | The first answer was not a `402`, whatever its status (an error included). Nothing was signed. | `response` |

Known denials are `rejected` results with a `PaymentErrorCode`. Anything unexpected (an RPC outage, a bug) is thrown as a plain `Error`, with the original error in `cause`; the payment then stays `pending` if a signature may have been used.

| `PaymentErrorCode` | When |
|---|---|
| `ORIGIN_NOT_ALLOWED` | The URL's origin is not in `rules.allowedOrigins`. `client.fetch` returns it before any request. |
| `RECIPIENT_NOT_ALLOWED` | The offer's `payTo` is not in `rules.allowedRecipients`. |
| `AMOUNT_ABOVE_LIMIT` | The price is above `rules.maxPerPayment` for that asset. |
| `DAILY_BUDGET_EXCEEDED` | The price would pass `budget.dailyLimits` for the UTC day. |
| `AUTHORIZATION_TOO_LONG` | The offer asks for a longer validity than `rules.maxValiditySeconds`. |
| `UNSUPPORTED_SCHEME` | The offer is not x402 v2 `exact` on an EVM network, or asks for a validity that is not a whole number of seconds above 0. |
| `UNSUPPORTED_ASSET` | The asset is not in the configured `assets`. |
| `NO_FUNDED_NETWORK` | No configured network has enough free balance for the price, or the offer is only for networks that are not configured. |
| `PAYMENT_ID_CONFLICT` | The `paymentId` already belongs to a different request. |
| `INTENT_MISMATCH` | What would be signed differs from what was validated. A fail-closed check. |
| `POLICY_DENIED` | A WDK Core policy denied it (native entry only). |
| `PROTOCOL_UNAVAILABLE` | The protocol is not registered on the account (native entry only). |
| `INVALID_CONFIG` | A limit in `rules.maxPerPayment` or `budget.dailyLimits` is not a `bigint` of 0 or more, `rules.maxValiditySeconds` is not a whole number above 0, `rules.allowedRecipients` is not an array of `0x` addresses, or `rules.allowedOrigins` is not an array, or `logPageBlocks` of the chain view is not a whole number above 0. Thrown by `createX402Client`, `X402ProtocolEvm` and `createRpcChainView` when they are created, not returned as a result. |

## Uncertain payments and `reconcile`

When the module cannot tell whether a payment went through (a timeout after signing, an ambiguous answer, a missing receipt), the result is `pending`. It is never assumed paid or unpaid: the budget stays reserved until there is evidence.

```js
const result = await client.fetch(url, { paymentId: 'report-1' })

if (result.status === 'pending') {
  // later, when the chain has had time to confirm
  const closed = await client.payments.reconcile('report-1')
  // 'settled' with the tx hash, 'released' if the authorization expired unused, or still 'pending'
}
```

`reconcile` asks the chain: was the authorization used (EIP-3009 `authorizationState`)? Is there a matching transfer from the payer to the recipient for that amount? Has the authorization expired, by the **chain's** timestamp and not your clock? Only evidence closes a payment: local time, a negative answer from the seller or an RPC error never release a reservation. It is called by `paymentId` (it does not run by itself at startup), and the log search covers the last `lookbackBlocks` blocks (50,000 by default, about 2.8 hours on Base), newest first, in pages of `logPageBlocks` (200 by default); an older payment stays `pending`. An authorization the payer canceled on chain (EIP-3009 `cancelAuthorization`) stays `pending` until it expires, then is released.

`reconcile` also verifies a `settled` payment whose evidence is not from the chain (`source: 'seller'` or none). It finds the transfer by the nonce, within the same `lookbackBlocks`, not by the seller's `txHash`, which could point to another transfer with the same payer, recipient and amount. If the chain confirms it, the evidence becomes the chain's (`source: 'chain'`, its `txHash`), with no new event. Otherwise the payment stays as it was: `settled` with the seller's evidence, never released. Each call searches again, so a receipt older than `lookbackBlocks` costs up to `lookbackBlocks / logPageBlocks` log requests per `reconcile`.

The `reason` of a `pending` result says why. The store keeps the last one (`notePending`), so a retry with the same `paymentId` returns it.

## The spend store

The store keeps the budget, the reservations and the result of each attempt. `createMemorySpendStore()` is enough for tests and short-lived scripts: it **does not survive a restart**. For anything else, implement the `SpendStore` contract on your database:

| Method | What it must do |
|---|---|
| `get({ budgetId, paymentId })` | The saved entry, or `null`. |
| `getReserved({ payer, network, asset })` | Sum of open reservations, including previous days. |
| `reservePending(entry, { dailyLimit, observedBalance })` | **Atomically** check the daily limit and the free balance and reserve. Returns `won`, `existing`, `conflict` or `limit_exceeded` (`DAILY_BUDGET_EXCEEDED` or `NO_FUNDED_NETWORK`). |
| `confirm(key, evidence)` | `pending` → `settled`. |
| `release(key, evidence)` | `pending` → `rejected` or `released`, by `evidence.kind`. |
| `notePending(key, reason)` | Save why a `pending` entry is still pending (the last one replaces it). A closed entry is returned as it is; an unknown key throws. |
| `verifySettlement(key, evidence)` | A `settled` entry whose evidence is not `source: 'chain'` takes the given evidence (a `settlement` with `source: 'chain'`). Any other entry is returned as it is; an unknown key throws. A store without it still works: the settlement stays unverified. |

Every transition must be atomic and idempotent: two parallel attempts for the same payment must produce one winner, and only the winner reaches the signer. The full types (`SpendEntry`, `Evidence`, `ReserveResult`) ship with the package and are exported from its entry point (`import('@space-uy/wdk-protocol-x402-evm').SpendStore`).

## Assets and networks

The default catalog, `ASSET_CATALOG`, has one entry: test USDC on Base Sepolia. To pay with another EIP-3009 token, add an entry:

```js
const assets = [
  ...ASSET_CATALOG,
  {
    network: 'eip155:<chain id>',                         // CAIP-2 id of a testnet
    contract: '0x...',                                    // token contract
    logicalAsset: 'USDC',                                 // same name for the same money across networks
    decimals: 6,
    eip712Domain: { name: '<token name>', version: '<version>' } // the domain the token expects in EIP-3009
  }
]
```

The token must implement EIP-3009 `transferWithAuthorization`. `rules.maxPerPayment` and `budget.dailyLimits` are keyed by `logicalAsset`. An offer for an asset that is not in the list is rejected with `UNSUPPORTED_ASSET`. Add a network to `networks` and to `rpcUrls`, in order of preference: the client picks the first one that has free balance. Only test USDC on Base Sepolia was tested; check any other token, network and its `eip712Domain` yourself on a testnet first.

## Events

`onPaymentEvent(event)` is called after each state is persisted, with `{ type, paymentId, network?, assetId?, amount?, code?, txHash?, reason? }`:

| `type` | When |
|---|---|
| `rejected` | A denial before signing (`code` has the `PaymentErrorCode`). |
| `signed` | The account signed. Exactly one per payment. |
| `pending` | The outcome is uncertain (`reason` says why). |
| `settled` | The seller's receipt reported success, or `reconcile` found the transfer on chain (`txHash`). |
| `released` | A reservation was closed by evidence. |

The client waits for the callback, so keep it fast; an error inside it is ignored and never changes the payment. Events never carry keys, signatures, authorizations or URLs with parameters, so they are safe to log or use as an audit trail.

## Native entry (WDK Core)

`@space-uy/wdk-protocol-x402-evm/native` registers the protocol in WDK Core, so that policies govern the payment:

- `X402ProtocolEvm`: the protocol you register on a WDK account. Its only public method is `authorizePayment`.
- `createNativeAuthorizer({ networks, label })`: gives `createX402Client` an authorizer that asks the account for its protocol (`account.getX402Protocol(label)`). `client.fetch` does not change.

```js
import { createX402Client } from '@space-uy/wdk-protocol-x402-evm'
import { X402ProtocolEvm, createNativeAuthorizer } from '@space-uy/wdk-protocol-x402-evm/native'

account.registerProtocol('x402', X402ProtocolEvm, { network, assets, rules, budget })

const networks = [{ network, getAccount: async () => account }]
const client = createX402Client({ networks, assets, rules, budget, chain, authorizer: createNativeAuthorizer({ networks, label: 'x402' }) })
```

> **Not usable from npm alone.** The native entry needs small, additive changes to three Tether repositories (`@tetherto/wdk-wallet`, `@tetherto/wdk` and `@tetherto/wdk-policies`) that are not published. We are waiting for Tether's approval to contribute them to their repositories; until then they live in forks. `@tetherto/wdk-wallet` is an optional peer dependency, and nothing outside `src/native/` imports it. The standalone entry above needs none of them.

**Conditions on WDK Core**

- **The three forks, for now.** They are temporary: the changes are waiting for Tether's approval to be merged into the official WDK packages, and once those are published they are installed from npm like any other dependency. Until then, install the forks from `npm pack` tarballs: clone `wdk`, `wdk-wallet` and `wdk-policies` next to `wdk-x402-demo`, and follow [its steps](https://github.com/SpaceUY/wdk-x402-demo#client-on-wdk-core): `npm run install:forks` packs the three and installs them in one `npm install --no-save`. This package comes from npm.
- **One copy of `@tetherto/wdk-wallet`.** Core finds `X402Protocol` with `instanceof`. Check it with `npm run check:single-wallet` in the demo.
- **Middlewares after `WdkPolicies.attach`**, or ones that modify the account in place. Otherwise neither policy runs.
- **An explicit `ALLOW` rule for `authorizePayment` and for `signTypedData`** once any policy applies to the account. Without one, `NO_APPLICABLE_RULE`. Example in the [`wdk-policies` README](https://github.com/SpaceUY/wdk-policies#x402-payments).
- **Versions:** tested with the forks in [Pinned versions](https://github.com/SpaceUY/wdk-protocol-x402-evm#pinned-versions). The unpublished changes on upstream `wdk-wallet` (the `protocolType` getter and the `Protocol` type) are not supported yet.

**Global or per-account registration.** `wdk.registerProtocol(blockchain, label, X402ProtocolEvm, config)` builds the protocol for every account of that blockchain with the same `config`, so those accounts share `budget.id`, the store, the daily limit and the `paymentId` space. To keep them apart, register on each account with `account.registerProtocol` and its own `budget.id`, under a label that is not registered globally: a global registration with the same label wins.

## Try it on Base Sepolia

1. Create a throwaway wallet (never a key that holds real funds) and put its private key in `BUYER_PRIVATE_KEY`.
2. Get test USDC for its address from the [Circle faucet](https://faucet.circle.com) (choose Base Sepolia). The buyer needs **no ETH**: the facilitator sends the transaction.
3. Use a Base Sepolia RPC URL in `RPC_URL` and an x402 v2 seller that charges in USDC on `eip155:84532`.
4. Set `allowedOrigins` and `allowedRecipients` to that seller's origin and `payTo`, and call `client.fetch`.
5. Look the `txHash` up on [sepolia.basescan.org](https://sepolia.basescan.org).

Call it again with the same `paymentId`: it returns the stored result and signs nothing.

## Limitations

- `POST`, `upfront` and `escrow` are out of scope. Reconciliation is invoked by payment ID; automatic reconciliation on startup is not included.
- The module is not a defense against a compromised process, or anyone holding the raw account or the seed. An allowed call can still spend within its scope even if it comes from a prompt injection: the limits bound the damage, they do not remove it.
- The facilitator is third-party. The balance is read over RPC; a public RPC can fail (`NO_FUNDED_NETWORK` once on a freshly funded account). Concurrency protection covers the attempts that share a store.
- The full HTTP client does not run on Bare yet; the native protocol does.
- `wdk-policies` is marked experimental by Tether, and the native entry inherits that status.
- The native entry skips both policies in one documented setup: a WDK middleware registered before `WdkPolicies.attach` that returns a new object instead of modifying the account. See the [`wdk-policies` README](https://github.com/SpaceUY/wdk-policies#x402-payments).
- The daily budget trusts whoever calls `authorizePayment`: each payment is booked on the UTC day of the moment of signing (the intent's `validAfter` plus its 600 s margin), which that caller provides. `client.fetch` takes it from the device clock.
- The origin also comes from the caller. `client.fetch` takes it from the parsed URL; code that calls `authorizePayment` directly reports `intent.origin` itself. Only `createX402Client` checks at creation that each `allowedOrigins` entry is written as `URL.origin`.
- One signature per `paymentId`, per store: a new `paymentId` pays again, and separate stores do not see each other.
- Tested accounts: EOAs, and a deployed 1-of-1 Safe through `@tetherto/wdk-wallet-evm-erc-4337`, standalone and on WDK Core with policies (Base Sepolia, test USDC). Undeployed Safes, multi-owner Safes, delegation and other smart accounts were not tested.
- `https://sepolia.base.org` answers `eth_getLogs` only for ranges of up to 200 blocks, so `logPageBlocks` must stay at 200 or below with it. A `pending` payment whose authorization was used more than `lookbackBlocks` ago stays `pending` until it is reconciled with a larger `lookbackBlocks`.

## License

Apache-2.0
