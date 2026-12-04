# wdk-protocol-x402-evm

> Status: stage 1 (testnet only). The payment flow works end to end with the in-memory store; the SQLite store lives in the demo repo. It has not been run on Base Sepolia with real money yet.

## What is this?

Some APIs charge a small price each time you use them. [x402](https://github.com/x402-foundation/x402) is a way to pay for that with a crypto wallet, right inside the web request.

This module lets an app that uses a [WDK](https://docs.wdk.tether.io/sdk/core-module/) wallet pay for those APIs, safely and automatically.

## How it works, in simple words

1. The app asks an API for a report.
2. The API answers: "That costs 0.02 USDC" (this is the `402` response).
3. The module picks a network where the wallet has money.
4. WDK Core checks the rules: is this API allowed? Is the price okay?
5. The wallet signs the payment and the module asks again.
6. The API sends back the report.

If something breaks halfway, the module checks what really happened before trying to pay again. So nobody pays twice.

## What the app controls

- Which APIs and recipients are allowed.
- The max price per payment.
- The max spending per day.
- Where payments are saved (the "store").

## Folders

| Folder | What goes here |
| --- | --- |
| `src/types.js`, `src/errors.js` | The shared shapes and error codes. The contract between devs. |
| `src/client/` | Asks the API and handles the `402` answer. |
| `src/authorization/` | Checks the rules, reserves the money, signs once. |
| `src/networks/` | Picks a network that has enough balance. |
| `src/budget/` | Keeps track of how much was spent or reserved. |
| `src/reconcile/` | Recovers payments that got stuck or unclear. |
| `src/events/` | Tells the app what happened: rejected, signed, pending, settled. |
| `tests/` | Tests. `tests/fakes/` has stand-ins for parts another dev is still building. |
| `docs/task-split.md` | Who builds what, in what order, and how we know it is done. |

The demo lives in a separate repo, `wdk-x402-demo`. It has a small fake API that charges for `GET /report`, a SQLite store, and two scripts, `manual.ts` (still to be written) and `with-module.ts`. They do the same thing, one by hand and one with this module, so we can compare them.

## How to use it

```js
import { ASSET_CATALOG, createMemorySpendStore, createRpcChainView, createX402Client } from 'wdk-protocol-x402-evm'

const client = createX402Client({
  networks: [{ network: 'eip155:84532', getAccount: async () => account }], // account: getAddress, getTokenBalance, signTypedData
  assets: ASSET_CATALOG,
  rules: {
    allowedOrigins: ['https://api.example.com'],
    allowedRecipients: ['0x...'],
    maxPerPayment: { USDC: 20_000n }, // 0.02 USDC, in minimum units
    maxValiditySeconds: 300
  },
  budget: { id: 'my-app', dailyLimits: { USDC: 50_000n }, store: createMemorySpendStore() },
  chain: createRpcChainView({ rpcUrls: { 'eip155:84532': 'https://sepolia.base.org' } }),
  onPaymentEvent: (event) => console.log(event.type, event.paymentId)
})

const result = await client.fetch('https://api.example.com/report', { paymentId: 'order-1' })
// result.status: 'free' | 'settled' | 'pending' | 'rejected' | 'released'
// A 'pending' payment is settled or released later with: await client.payments.reconcile('order-1')
```

- Amounts are always `bigint` in minimum units. The client checks the config when it is created and throws if something is missing.
- The same `paymentId` never pays twice. Use a new one for each purchase.
- The types of the config and the results are exported, for example `Rules`, `SpendStore` and `PaymentResult`.
- `createMemorySpendStore` is for tests: it forgets everything on restart. An app needs a persistent store with the `SpendStore` contract; the demo repo has one on SQLite.

## Where the code is

| Part | Status |
| --- | --- |
| Client, payment codec, network choice, rules and signing, reconcile | Done. |
| In-memory store | Done, for tests. |
| SQLite store, seller API and demo clients | In `wdk-x402-demo`. |
| Native registration in WDK Core | Stage 2. Not started. |

## First goal

Pay 0.02 test USDC on Base Sepolia (a test network, no real money).
