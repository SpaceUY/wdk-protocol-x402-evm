# @space-uy/wdk-protocol-x402-evm

x402 buyer module for [WDK](https://docs.wdk.tether.io/sdk/core-module/) wallets. Pay for APIs that charge per call, inside limits your app defines, decided **before** any signature exists.

Built by [SpaceDev](https://github.com/SpaceUY). Testnet and test wallets only. This is not an official Tether package.

## What it is

[x402](https://github.com/x402-foundation/x402) lets a wallet pay for an API inside the web request: the provider answers `402 Payment Required` with its price, the client asks again with a signed authorization (EIP-3009 `transferWithAuthorization`) in the `PAYMENT-SIGNATURE` header, and the provider's facilitator settles it on chain.

An app or agent that signs automatically can overpay, pay the wrong recipient, pay twice for the same resource, or lose the response after signing and not know whether the charge went through. The protocol does not settle those questions; the buyer does. This module answers them in one place:

| | |
|---|---|
| **Limits before signing** | Allowed origins and recipients, a cap per payment, a maximum validity and a daily budget per asset. A rejected payment leaves no signature and no spent budget. |
| **No double payments** | The budget is reserved first and the account signs once. Retrying with the same `paymentId` returns what was already recorded. |
| **Recovery** | A lost response or a timeout leaves the payment `pending`; `payments.reconcile` closes it later with on-chain evidence (nonce, transfer, expiry). |
| **Network choice** | With several networks configured, it picks the first one with free balance (balance minus reservations). |
| **WDK policies** | Registered in WDK Core, the payment is governed like a swap or a bridge: both the intent (`authorizePayment`) and the signature (`signTypedData`). See [Native entry](#native-entry-wdk-core). |

Scope: x402 v2 buyer payments for EVM `GET` requests, `exact` scheme with EIP-3009.

## Install

```bash
npm install @space-uy/wdk-protocol-x402-evm
```

JavaScript ESM with JSDoc; the TypeScript types are generated and included. Node `^22.21` or `>=24.9`. The only dependency is `@x402/core` (pinned to `2.33.0`).

## Quick start

```js
import { ASSET_CATALOG, createMemorySpendStore, createRpcChainView, createX402Client } from '@space-uy/wdk-protocol-x402-evm'

const network = 'eip155:84532' // Base Sepolia

const client = createX402Client({
  networks: [{ network, getAccount: async () => account }], // any account that signs EIP-712
  assets: ASSET_CATALOG,
  rules: {
    allowedOrigins: ['https://api.example.com'],
    allowedRecipients: [payTo],
    maxPerPayment: { USDC: 20_000n }, // 0.02 USDC, in minimum units
    maxValiditySeconds: 300
  },
  budget: { id: 'my-agent', dailyLimits: { USDC: 50_000n }, store: createMemorySpendStore() },
  chain: createRpcChainView({ rpcUrls: { [network]: rpcUrl } }),
  onPaymentEvent: (event) => { /* rejected, signed, pending, settled... */ }
})

const result = await client.fetch('https://api.example.com/report', { paymentId: 'report-1' })
```

Amounts are `bigint` in minimum units, never `number`. The in-memory store does not survive a restart: for that, implement the `SpendStore` contract (see `src/types.js`).

### What `client.fetch` returns

| Status | Meaning |
|---|---|
| `settled` | Paid, with settlement evidence (`txHash`). |
| `rejected` | Rejected before signing, with a `PaymentErrorCode`. |
| `pending` | The money may have moved: reconcile it before paying again. |
| `released` | The reservation was released, with the evidence that closed it. |
| `free` | The resource needed no payment. |

`PaymentErrorCode`: `POLICY_DENIED`, `ORIGIN_NOT_ALLOWED`, `RECIPIENT_NOT_ALLOWED`, `AMOUNT_ABOVE_LIMIT`, `DAILY_BUDGET_EXCEEDED`, `UNSUPPORTED_SCHEME`, `UNSUPPORTED_ASSET`, `AUTHORIZATION_TOO_LONG`, `NO_FUNDED_NETWORK`, `INTENT_MISMATCH`, `PAYMENT_ID_CONFLICT`, `PROTOCOL_UNAVAILABLE`.

## How a payment works

1. The client asks for the resource and reads the `402` offer.
2. The authorizer checks the offer against your rules (origin, recipient, cap, validity, daily budget).
3. The budget is reserved in the store, persisted **before** the signature.
4. The account signs once. Only the winner of the reservation reaches the signer.
5. The client sends the payment and reads the receipt. The result is saved under the `paymentId`.

If something breaks halfway, the module checks what really happened before trying to pay again. A reservation is never released, and a spend never confirmed, without evidence: local time, a negative answer from the seller or an RPC error do not count.

## Exports

| Export | What it is |
|---|---|
| `createX402Client` | The HTTP client: `fetch`, `payments.reconcile`, x402 codec. |
| `createAuthorizer` | Validates the offer, reserves the budget, signs once. |
| `createMemorySpendStore` | In-memory `SpendStore`. |
| `createRpcChainView` | Chain view over RPC, used for balances and reconciliation. |
| `ASSET_CATALOG` | Default asset catalog (one entry: USDC on Base Sepolia). |
| `PaymentError`, `PaymentErrorCode` | The error type and its codes. |

Applications configure the EVM networks and the asset catalog; assets missing from the configured catalog are rejected with `UNSUPPORTED_ASSET`.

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

## Limitations

- Only test USDC on Base Sepolia was tested end to end. USD₮0 was **not** tested.
- `POST`, `upfront` and `escrow` are out of scope. Reconciliation is invoked by payment ID; automatic reconciliation on startup is not included.
- The module is not a defense against a compromised process, or anyone holding the raw account or the seed. An allowed call can still spend within its scope even if it comes from a prompt injection: the limits bound the damage, they do not remove it.
- The facilitator is third-party. Concurrency protection covers the attempts that share a store.
- The full HTTP client does not run on Bare yet; the native protocol does.
- `wdk-policies` is marked experimental by Tether, and the native entry inherits that status.

## License

Apache-2.0
