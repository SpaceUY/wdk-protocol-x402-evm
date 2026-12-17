<p align="center">
  <img
    src="docs/assets/hero.svg"
    alt="WDK x402 · wdk-protocol-x402-evm · x402 buyer module: validate, reserve, sign once, reconcile · built by SpaceDev"
    width="900"
  />
</p>

<p align="center">
  <strong>Pay for APIs with a WDK wallet, inside limits the app defines, decided before any signature exists.</strong>
</p>

<p align="center">
  <code>X402 V2 BUYER</code>
  &nbsp;·&nbsp;
  <code>EXACT · EIP-3009</code>
  &nbsp;·&nbsp;
  <code>RESERVE BEFORE SIGNING</code>
  &nbsp;·&nbsp;
  <code>SIGN ONCE</code>
  &nbsp;·&nbsp;
  <code>TESTNET ONLY</code>
</p>

<p align="center">
  <sub>JavaScript ESM + JSDoc · <code>@x402/core</code> 2.33.0 · optional peer <code>@tetherto/wdk-wallet</code> 1.0.0-beta.28</sub>
</p>

<p align="center">
  <sub>Repositories: <code>wdk-protocol-x402-evm</code> (this repo) &nbsp;·&nbsp; <a href="https://github.com/SpaceUY/wdk-x402-demo"><code>wdk-x402-demo</code></a> &nbsp;·&nbsp; <a href="https://github.com/SpaceUY/wdk-wallet"><code>wdk-wallet</code></a> &nbsp;·&nbsp; <a href="https://github.com/SpaceUY/wdk"><code>wdk</code></a> &nbsp;·&nbsp; <a href="https://github.com/SpaceUY/wdk-policies"><code>wdk-policies</code></a></sub>
</p>

## What this is

<p>
  More and more APIs charge per call, and <a href="https://github.com/x402-foundation/x402">x402</a> lets a wallet pay
  for them inside the web request itself: the provider answers <code>402 Payment Required</code> with its price, the
  client asks again with a signed payment, and the provider settles it on the blockchain. No accounts, no API keys, no
  invoices.
</p>

<p>
  <code>wdk-protocol-x402-evm</code> is the buyer side for apps and agents that hold a
  <a href="https://docs.wdk.tether.io/sdk/core-module/">WDK</a> wallet. Tether's WDK can already sign an x402
  payment; this module adds what a wallet that pays on its own needs before it is allowed to:
</p>

<table>
  <tr>
    <td width="25%" valign="top"><strong>Limits</strong><br><br>Allowed origins and recipients, a cap per payment, a maximum validity and a daily budget, all checked before anything is signed.</td>
    <td width="25%" valign="top"><strong>One signature per payment</strong><br><br>The budget is reserved first and the account signs once per <code>paymentId</code>. A retry with the same <code>paymentId</code> and store recovers the result.</td>
    <td width="25%" valign="top"><strong>Recovery</strong><br><br>If a response is lost, the payment stays <code>pending</code> and is closed later with on-chain evidence.</td>
    <td width="25%" valign="top"><strong>WDK policies</strong><br><br>Registered in WDK Core, the payment is governed like a swap or a bridge: the intent and the signature.</td>
  </tr>
</table>

<p>
  Use it standalone with any account that signs EIP-712, or register it in WDK Core. The app calls the same
  <code>client.fetch(url, { paymentId })</code> either way.
</p>

<p>
  <strong>Built with:</strong>
  <code>@x402/core</code>
  · JavaScript ESM + JSDoc (types generated with <code>tsc</code>)
  · Jest
  · standard
</p>

## The problem

<p>
  An app or agent that pays for APIs with its wallet needs limits that the HTTP 402 flow does not provide on its
  own. Whoever signs automatically can overpay, pay the wrong recipient, pay twice for the same resource, or lose the
  response after signing and not know whether the charge went through. The protocol does not settle these
  questions: the buyer does.
</p>

<blockquote>
  This module puts those decisions in a single place, before any signature exists, with explicit rules (origin,
  recipient, per-payment cap, maximum validity, daily budget) and persistent state.
</blockquote>

## Two ways to use it

<p align="center">
  <img
    src="docs/assets/two-ways.svg"
    alt="Standalone (@space-uy/wdk-protocol-x402-evm, no forks) versus native in WDK Core (@space-uy/wdk-protocol-x402-evm/native, needs the wdk-wallet, wdk and wdk-policies forks), both with client.fetch"
    width="900"
  />
</p>

<table>
  <tr>
    <th></th>
    <th>Standalone</th>
    <th>Native in WDK Core</th>
  </tr>
  <tr>
    <td><strong>Entry point</strong></td>
    <td><code>@space-uy/wdk-protocol-x402-evm</code></td>
    <td><code>@space-uy/wdk-protocol-x402-evm/native</code></td>
  </tr>
  <tr>
    <td><strong>Needs the forks</strong></td>
    <td>No. Only dependency: <code>@x402/core</code>. <code>@tetherto/wdk-wallet</code> is an <strong>optional</strong> peer, and nothing outside <code>src/native/</code> imports it</td>
    <td>Yes: <code>wdk-wallet</code> (base class <code>X402Protocol</code>), <code>wdk</code> (<code>getX402Protocol</code>), and <code>wdk-policies</code> (governance of the protocol)</td>
  </tr>
  <tr>
    <td><strong>Account</strong></td>
    <td>Any account that signs EIP-712 (the demo uses a <code>viem</code> account)</td>
    <td>A real WDK account, from <code>wdk.getAccount</code></td>
  </tr>
  <tr>
    <td><strong>Who decides whether to sign</strong></td>
    <td>The module's <code>createAuthorizer</code></td>
    <td><code>X402ProtocolEvm</code>, inside the governed account</td>
  </tr>
  <tr>
    <td><strong>Controls</strong></td>
    <td>The module's limits</td>
    <td>The same limits <strong>plus</strong> Core policies on <code>authorizePayment</code> and <code>signTypedData</code></td>
  </tr>
  <tr>
    <td><strong>App interface</strong></td>
    <td><code>client.fetch(url, { paymentId })</code></td>
    <td>The same</td>
  </tr>
  <tr>
    <td><strong>When to use it</strong></td>
    <td>Pay with x402 without touching WDK</td>
    <td>Have WDK policies govern payments</td>
  </tr>
</table>

<p>
  Moving from one to the other does not force an app rewrite: in the native way you only inject
  <code>createNativeAuthorizer</code> and register <code>X402ProtocolEvm</code> on the account.
</p>

<blockquote>
  The native way needs the three Tether forks (<code>wdk-wallet</code>, <code>wdk</code>,
  <code>wdk-policies</code>). They are not published yet, so they are installed from <code>npm pack</code>
  tarballs: <code>wdk-x402-demo</code> does it with <code>npm run install:forks</code> (see
  <a href="#native-in-wdk-core">Native in WDK Core</a>). The standalone way needs none of them.
</blockquote>

### Standalone

```bash
npm install @space-uy/wdk-protocol-x402-evm
```

The demo client `with-module.ts` uses this configuration, with the demo's SQLite store in place of `createMemorySpendStore()`:

```js
import { ASSET_CATALOG, createMemorySpendStore, createRpcChainView, createX402Client } from '@space-uy/wdk-protocol-x402-evm'

const network = 'eip155:84532' // Base Sepolia

const client = createX402Client({
  networks: [{ network, getAccount: async () => account }], // any account that signs EIP-712
  assets: ASSET_CATALOG,
  rules: {
    allowedOrigins: ['http://localhost:4021'],
    allowedRecipients: [payTo],
    maxPerPayment: { USDC: 20_000n }, // 0.02 USDC, in minimum units
    maxValiditySeconds: 300
  },
  budget: { id: 'my-agent', dailyLimits: { USDC: 50_000n }, store: createMemorySpendStore() },
  chain: createRpcChainView({ rpcUrls: { [network]: rpcUrl } }),
  onPaymentEvent: (event) => { /* rejected, signed, pending, settled... */ }
})

const result = await client.fetch('http://localhost:4021/report', { paymentId: 'report-1' })
```

The in-memory store does not survive a restart. A store that survives one implements the `SpendStore` contract of `src/types.js`; the demo has one on SQLite.

### Native in WDK Core

> **Not usable from npm alone.** This entry needs the three Tether forks (`wdk-wallet`, `wdk`, `wdk-policies`), which are not published. We are waiting for Tether's approval to contribute those changes to their repositories. The entry ships in the package so the integration is ready for when they are; until then, install the forks from `npm pack` tarballs, as listed under **Conditions on WDK Core** below.

The main entry has no dependency on `@tetherto/wdk-wallet`. The native part lives in its own entry, `@space-uy/wdk-protocol-x402-evm/native`, and needs `@tetherto/wdk-wallet` installed (it is an optional peer dependency).

- `X402ProtocolEvm`: the protocol you register on a WDK account. Its only public method is `authorizePayment`. It runs the same checks as `createAuthorizer`, on the account Core gives it, so a policy on the account also governs `signTypedData`.
- `createNativeAuthorizer({ networks, label })`: gives `createX402Client` an `authorizer` that asks the account for its protocol (`account.getX402Protocol(label)`). `client.fetch` does not change.

```js
import { createX402Client } from '@space-uy/wdk-protocol-x402-evm'
import { X402ProtocolEvm, createNativeAuthorizer } from '@space-uy/wdk-protocol-x402-evm/native'

account.registerProtocol('x402', X402ProtocolEvm, { network, assets, rules, budget })

const networks = [{ network, getAccount: async () => account }]
const client = createX402Client({ networks, assets, rules, budget, chain, authorizer: createNativeAuthorizer({ networks, label: 'x402' }) })
```

Two cases come back as `rejected`, with zero signatures and the original error in `cause`: the protocol is not registered (`PROTOCOL_UNAVAILABLE`) and a policy denies `authorizePayment` (`POLICY_DENIED`). Any other error is thrown, and the client leaves the payment `pending`.

**Conditions on WDK Core**

- **The three forks, for now.** They are temporary: the changes are waiting for Tether's approval to be merged into the official WDK packages, and once those are published they are installed from npm like any other dependency. Until then, install the forks from `npm pack` tarballs: clone `wdk`, `wdk-wallet` and `wdk-policies` next to `wdk-x402-demo`, and follow [its steps](https://github.com/SpaceUY/wdk-x402-demo#client-on-wdk-core): `npm run install:forks` packs the three and installs them in one `npm install --no-save`. This module comes from npm.
- **One copy of `@tetherto/wdk-wallet`.** Core finds `X402Protocol` with `instanceof`. Check it with `npm run check:single-wallet` in the demo.
- **Middlewares after `WdkPolicies.attach`**, or ones that modify the account in place. Otherwise neither policy runs.
- **An explicit `ALLOW` rule for `authorizePayment` and for `signTypedData`** once any policy applies to the account. Without one, `NO_APPLICABLE_RULE`. Example in the [`wdk-policies` README](https://github.com/SpaceUY/wdk-policies#x402-payments).
- **Versions:** tested with the forks in [Pinned versions](#pinned-versions). The unpublished changes on upstream `wdk-wallet` (the `protocolType` getter and the `Protocol` type) are not supported yet.

**Global or per-account registration.** `wdk.registerProtocol(blockchain, label, X402ProtocolEvm, config)` builds the protocol for every account of that blockchain with the same `config`, so those accounts share `budget.id`, the store, the daily limit and the `paymentId` space. To keep them apart, register on each account with `account.registerProtocol` and its own `budget.id`, under a label that is not registered globally: a global registration with the same label wins.

## What we built

<table>
  <tr>
    <td width="25%" valign="top">
      <strong>Client</strong><br><br>
      <code>createX402Client</code><br><br>
      Reads the 402, picks a network with free balance, sends the payment, reads the receipt.
    </td>
    <td width="25%" valign="top">
      <strong>Authorizer</strong><br><br>
      <code>createAuthorizer</code><br><br>
      Validates the offer against the rules, reserves the budget, signs once.
    </td>
    <td width="25%" valign="top">
      <strong>Spend store</strong><br><br>
      <code>SpendStore</code><br><br>
      Budget, reservations and the result of each attempt. In-memory store included.
    </td>
    <td width="25%" valign="top">
      <strong>Reconcile</strong><br><br>
      <code>payments.reconcile</code><br><br>
      Closes uncertain payments with on-chain evidence: nonce, transfer, expiry.
    </td>
  </tr>
</table>

<p>
  The scope is x402 v2 buyer payments for EVM <code>GET</code> requests using the <code>exact</code> scheme with
  EIP-3009. Applications configure the EVM networks and the asset catalog; the default catalog
  (<code>ASSET_CATALOG</code>) contains one entry, USDC on Base Sepolia.
</p>

## The repositories

Five repositories make up the proposal. The first two are new; the other three are forks of Tether's repositories with small, additive changes.

| Repo | Purpose | Change vs. upstream |
|---|---|---|
| [`wdk-protocol-x402-evm`](https://github.com/SpaceUY/wdk-protocol-x402-evm) | Buyer module: HTTP client, x402 codec, asset catalog, network selection, authorization, store contract, reconciliation, events, `./native` entry | New repo |
| [`wdk-x402-demo`](https://github.com/SpaceUY/wdk-x402-demo) | `GET /report` seller, SQLite store, five clients (`manual.ts`, `with-module.ts`, `with-wdk-native.ts` and two Safe variants), native controlled cases, fork installation from tarballs | New repo |
| [`wdk-wallet`](https://github.com/SpaceUY/wdk-wallet) (fork of [`tetherto/wdk-wallet`](https://github.com/tetherto/wdk-wallet)) | Base class `X402Protocol` with `authorizePayment(request)` | +396 lines in 5 files. Changes nothing existing |
| [`wdk`](https://github.com/SpaceUY/wdk) (fork of [`tetherto/wdk`](https://github.com/tetherto/wdk)) | Core: the `x402` category, per-account and global registration, `getX402Protocol(label)` | +291/−9 in 4 files. Other categories are unchanged |
| [`wdk-policies`](https://github.com/SpaceUY/wdk-policies) (fork of [`tetherto/wdk-policies`](https://github.com/tetherto/wdk-policies)) | Governs `authorizePayment` and `signTypedData` on the governed account | +313/−20 in 7 files |

## Architecture

<p align="center">
  <img
    src="docs/assets/architecture.svg"
    alt="Repository map (module, demo, @x402/core and the three Tether forks, split by whether they need the forks) and the module components under src/"
    width="900"
  />
</p>

<p>
  The folders of <code>src/</code> talk to each other only through the contracts in <code>types.js</code> and
  <code>errors.js</code>. <code>native</code> connects to the client only by injecting an <code>authorizer</code>,
  and reuses <code>authorization</code> internally.
</p>

<table>
  <tr>
    <td><strong><code>src/types.js</code>, <code>src/errors.js</code></strong></td>
    <td>The shared shapes and error codes. The contract between the parts.</td>
  </tr>
  <tr>
    <td><strong><code>src/client/</code></strong></td>
    <td>Asks the API and handles the <code>402</code> answer: <code>fetch</code>, <code>payments.reconcile</code> and the x402 codec.</td>
  </tr>
  <tr>
    <td><strong><code>src/authorization/</code></strong></td>
    <td>Checks the rules, reserves the money, signs once.</td>
  </tr>
  <tr>
    <td><strong><code>src/networks/</code></strong></td>
    <td>The asset catalog, and the choice of a network that has enough free balance.</td>
  </tr>
  <tr>
    <td><strong><code>src/budget/</code></strong></td>
    <td>Keeps track of how much was spent or reserved (the in-memory <code>SpendStore</code>).</td>
  </tr>
  <tr>
    <td><strong><code>src/reconcile/</code></strong></td>
    <td>Recovers payments that got stuck or unclear, with a chain view over RPC.</td>
  </tr>
  <tr>
    <td><strong><code>src/events/</code></strong></td>
    <td>Tells the app what happened: rejected, signed, pending, settled, released.</td>
  </tr>
  <tr>
    <td><strong><code>src/native/</code></strong></td>
    <td>The WDK Core integration (<code>@space-uy/wdk-protocol-x402-evm/native</code>).</td>
  </tr>
  <tr>
    <td><strong><code>tests/</code></strong></td>
    <td>Tests. <code>tests/fakes/</code> has stand-ins for the account, the chain, the store and the WDK base class.</td>
  </tr>
</table>

The demo lives in a separate repo, `wdk-x402-demo`: a seller that charges for `GET /report`, a SQLite store, and five clients. `manual.ts`, `with-module.ts` and `with-wdk-native.ts` run the same scenario by hand, with this module, and on WDK Core; `with-safe.ts` and `with-safe-native.ts` repeat the last two from a Safe.

## How a payment works

<p align="center">
  <img
    src="docs/assets/payment-flow.svg"
    alt="Sequence of a successful payment: the reservation is persisted before the signature, and the account signs exactly once"
    width="900"
  />
</p>

<p>
  The client handles network, HTTP, and the attempt state. The authorizer validates, reserves, and requests the
  signature. The store keeps the budget, the reservations, and the result of each attempt. If something breaks
  halfway, the attempt stays <code>pending</code>: the same <code>paymentId</code> returns it instead of signing again,
  and <code>payments.reconcile</code> checks the chain before closing it. This needs a store that survives the restart
  and a retry with the same <code>paymentId</code>.
</p>

**What the app controls**

- Which origins and recipients are allowed.
- The max price per payment and the maximum validity of an authorization. An authorization is valid from 10 minutes before the signature (a margin for clocks that are ahead of the chain) until the offer's `maxTimeoutSeconds` after it; `maxValiditySeconds` is measured from the moment of signing.
- The max spending per day, per asset (UTC day).
- Limits are `bigint` in minimum units, 0 or more. Any other value makes `createX402Client` and `X402ProtocolEvm` throw a `PaymentError` with `INVALID_CONFIG` when they are created. The same happens when `maxValiditySeconds` is not a whole number above 0, `allowedRecipients` is not an array of `0x` addresses or `allowedOrigins` is not an array. `createRpcChainView` also throws it when `logPageBlocks` is not a whole number above 0. An empty list allows no one.
- The networks, the asset catalog and where payments are saved (the store).

**What `client.fetch` returns**

| Status | Meaning |
| --- | --- |
| `settled` | From `client.fetch`: the seller's receipt reports success for the payment's network and payer, and `txHash` comes from it; the module does not look it up on chain. A `txHash` that is not `0x` and 64 hex leaves the payment `pending`. The evidence has `source: 'seller'`. From `payments.reconcile`: the chain shows the authorization used and a matching transfer (`source: 'chain'`). `reconcile` on a payment settled by the seller verifies it on chain: if the chain confirms it, the evidence becomes the chain's; if not, it stays as it was and is never released. |
| `rejected` | Rejected before signing, with a `PaymentErrorCode`. |
| `pending` | The money may have moved: reconcile it before paying again. |
| `released` | The reservation was released, with the evidence that closed it. If the payer canceled the authorization on-chain, it is released once it expires, with `detail: 'canceled_by_payer'` and the cancel's `txHash`. |
| `free` | The first answer was not a `402`, whatever its status (an error such as `500` included). Nothing was signed. |

`client.fetch` throws a plain `Error` (with the original in `cause`) when nothing was paid: the first request fails or times out, the seller answers it with a redirect (redirects are not followed), or the payment fails before any attempt is stored. Each request to the seller is limited by `requestTimeoutMs` (60 seconds by default); once the authorization is signed, a timeout, a redirect or an answer without a readable receipt leaves the payment `pending`.

`PaymentErrorCode`: `POLICY_DENIED`, `ORIGIN_NOT_ALLOWED`, `RECIPIENT_NOT_ALLOWED`, `AMOUNT_ABOVE_LIMIT`, `DAILY_BUDGET_EXCEEDED`, `UNSUPPORTED_SCHEME`, `UNSUPPORTED_ASSET`, `AUTHORIZATION_TOO_LONG`, `NO_FUNDED_NETWORK`, `INTENT_MISMATCH`, `PAYMENT_ID_CONFLICT`, `PROTOCOL_UNAVAILABLE`, and `INVALID_CONFIG` (thrown when the client, the protocol or the chain view is created, never returned as a result).

## Guarantees

<p align="center">
  <img
    src="docs/assets/guarantees-and-states.svg"
    alt="Rejections with zero signatures (policy on authorizePayment, module limits, policy on signTypedData) and the payment states around Pending"
    width="900"
  />
</p>

<table>
  <tr>
    <td><strong>Zero signatures on any rejection</strong></td>
    <td>Every rejection case is tested with three checks: signatures, rows in the store, and authorized requests to the seller.</td>
  </tr>
  <tr>
    <td><strong>Reserve before signing, sign only once</strong></td>
    <td>Only the winner of the reservation reaches the single call to the signer. If the signature fails in an unknown way, the payment stays <code>pending</code>.</td>
  </tr>
  <tr>
    <td><strong>When in doubt, <code>pending</code></strong></td>
    <td>An ambiguous response, a timeout, or a missing receipt leaves the payment pending.</td>
  </tr>
  <tr>
    <td><strong>Never release or confirm without evidence</strong></td>
    <td>Local time, a negative answer from the seller, or an RPC error do not release a reservation. The receipt of the seller counts as evidence to confirm a payment, and <code>reconcile</code> checks the chain before it confirms or releases one.</td>
  </tr>
  <tr>
    <td><strong>Idempotency</strong></td>
    <td>Key <code>(budgetId, paymentId)</code> with a request fingerprint; the same <code>paymentId</code> recovers the state with no second signature while the store keeps it, and conflicts are detected.</td>
  </tr>
  <tr>
    <td><strong>Fail closed</strong></td>
    <td>The codec rejects invalid offers; a malformed authorize request throws before anything is reserved.</td>
  </tr>
  <tr>
    <td><strong>Amounts as <code>bigint</code></strong></td>
    <td>Never as <code>number</code>.</td>
  </tr>
  <tr>
    <td><strong>No sensitive data in logs or events</strong></td>
    <td>No keys, signatures, authorizations, or URLs with sensitive parameters.</td>
  </tr>
  <tr>
    <td><strong>Testnet only</strong></td>
    <td>Test wallets only. Seeds and keys only through environment variables.</td>
  </tr>
</table>

**Surface in native mode**

- `authorizePayment` is the **only** public method of `X402ProtocolEvm`; `wdk-policies` denies any other by default.
- The governed account hides `_` members; the protocol does not use them.
- Core builds the protocol on the governed account, however it is registered, so both policies apply. The exception is one setup, described under [Limitations](#limitations).
- With any policy in place, both operations need an explicit `ALLOW` rule: without one, `NO_APPLICABLE_RULE`.

<blockquote>
  <strong>Outside the threat model.</strong> A compromised process, or anyone holding references to the raw account
  or the seed, can bypass local controls. An allowed call can still spend within its scope even if it comes from a
  prompt injection: the limits bound the damage, they do not remove it. The facilitator is third-party; an external
  spend from the wallet changes the observed balance, and concurrency protection covers the attempts that share the
  store.
</blockquote>

## Compared with Tether's WDK today

<p align="center">
  <img
    src="docs/assets/before-vs-after.svg"
    alt="Signing path today (app, @x402/fetch, EVM account) versus with this proposal (native authorizer, getX402Protocol, policy on authorizePayment, X402ProtocolEvm, policy on signTypedData, EVM account)"
    width="900"
  />
</p>

<p>
  Tether already documents how to pay x402 with a WDK wallet: <code>WalletManagerEvm</code> is used as the signer
  of the <code>@x402/fetch</code> SDK, and USD₮0 on Plasma and Stable is recommended. This module does not replace
  that: it adds what that page leaves to the developer and integrates it into Core.
</p>

| Capability | Tether's WDK today | With this module |
|---|---|---|
| Pay an x402 resource | Yes, as an SDK pattern: EVM account + `@x402/fetch` (docs: wallet-evm beta.19, x402 2.26.0) | Client with its own codec on top of `@x402/core` 2.33.0; same WDK account |
| Protocol category in Core | No. Core recognizes `swap`, `bridge`, `lending`, `fiat`, `swidge`, and `sda` | Yes: `X402Protocol`, registration, and `getX402Protocol(label)` |
| Per-payment cap | Yes: `setSpendControls` of the x402 SDK (`maxAmountPerPayment` per asset) | Yes, plus origin, recipient, and maximum validity |
| Cumulative budget | Not documented. The policies docs say per-call limits are "not a total spending budget" | Daily budget per asset (UTC day), persisted and with reservations |
| Reserve before signing, and concurrency | Not documented | Atomic reservation in the store; one signature per attempt |
| Idempotency | Not documented | Key `(budgetId, paymentId)` with a request fingerprint; conflicts detected |
| Uncertain payment | The docs say to check the status before using the response body | Stays `pending` and is reconciled with on-chain evidence |
| Network choice | The default client takes the first compatible option, not by balance | Picks the first one with free balance (balance minus reservations) |
| Policies on the payment | The list of governable operations does not include x402. The x402 example uses the account directly | `authorizePayment` and `signTypedData` governed, with default-deny |
| Globally registered protocol | The docs warn that these receive the raw account, and their nested calls bypass the policy | For `x402`, Core builds on the governed account, also with global registration (one exception under [Limitations](#limitations)) |
| Tokens and networks | Recommends USD₮0 on Plasma and Stable | Configurable EVM networks and asset catalog. The default catalog contains USDC on Base Sepolia |

<sub>Sources: <code>upstream/main</code> of <code>wdk</code> (1.0.0-beta.24, 2026-12-02), <code>wdk-wallet</code> (1.0.0-beta.28, 2026-12-02) and <code>wdk-policies</code> (1.0.0-beta.3, 2026-12-04), and the public pages <a href="https://docs.wdk.tether.io/ai/x402">x402</a> and <a href="https://docs.wdk.tether.io/sdk/core-module/guides/transaction-policies">Transaction Policies</a>, read on 2026-12-11. "Not documented" means it does not appear on those pages, not that it does not exist.</sub>

<table>
  <tr>
    <td width="33%" valign="top">
      <strong>A single decision point</strong><br><br>
      Limits live before the signature and are not split between the app and the SDK.
    </td>
    <td width="33%" valign="top">
      <strong>State and recovery</strong><br><br>
      Budget, reservations, and attempts persist in the store; with a durable store, a crash leaves the attempt <code>pending</code> instead of signing it again.
    </td>
    <td width="33%" valign="top">
      <strong>Integration with policies</strong><br><br>
      An x402 payment is governed by the same mechanism as a swap or a bridge.
    </td>
  </tr>
</table>

## Use cases

| Case | How it is solved | Way |
|---|---|---|
| An agent consuming a paid API with a cap | Per-payment cap and daily budget; the third attempt is blocked before signing | Standalone or native |
| An origin allowed by the app but vetoed by corporate policy | A policy on `authorizePayment` denies it with 0 reservations and 0 signatures | Native |
| Control the exact content of what is signed | A policy on `signTypedData` allows or denies the EIP-712 message and the reservation is released | Native |
| Process crash or lost response | The same `paymentId` recovers the state and reconciles, with no second signature, if the store survives the restart | Both |
| Several networks configured | Picks the first with free balance; if all are exhausted, an error with no signature | Both |
| One budget per scope | A dedicated `budgetId` per client or per agent | Both |

## Verification

```bash
npm ci
npm test              # Jest (ESM)
npm run lint          # standard
npm run build:types   # regenerates types/ with tsc
```

What was run, on which runtimes and against which network is in [docs/verification.md](docs/verification.md).

## Supported accounts

The module asks the account for `getAddress`, `getTokenBalance` and `signTypedData`, takes the payer from `getAddress()` and treats the signature as opaque hex. It does not assume how an account signs: whether the signature is accepted is up to the token and the facilitator. This is what was validated end to end, all on Base Sepolia (`eip155:84532`) with test USDC, x402 v2 `exact` + EIP-3009 and the facilitator `https://x402.org/facilitator`. For the Safe, that combination is the whole supported scope:

| Account | Standalone | Native on WDK Core | `WdkPolicies` on Core |
|---|---|---|---|
| EOA: `viem` private-key account | Real payments | — | — |
| EOA: `wdk-wallet-evm` account from a seed | — | Real payments, without policies | Controlled cases |
| Safe 1-of-1, deployed, through `@tetherto/wdk-wallet-evm-erc-4337` `1.0.0-beta.30` | Real payments | Real payments, with policies | Real run (governance preflight) and controlled cases |

"Real payments" means two settled payments of 0.02 USDC and a third attempt blocked with `DAILY_BUDGET_EXCEEDED` before signing. "Controlled cases" means the native cases of the demo, with a simulated seller: policy vetoes on `authorizePayment` and `signTypedData` end with zero signatures. For the Safe, the calls were counted at the owner's key.

The [`wdk-x402-demo` evidence page](https://github.com/SpaceUY/wdk-x402-demo/blob/main/docs/evidence.md) lists the transaction hashes. Each Safe payment is a USDC `Transfer` from the Safe's own address and balance, sent by the facilitator with `transferWithAuthorization`.

How a Safe pays: `getAddress()` is the Safe, so the authorization is from the Safe. `signTypedData()` has the owner sign a `SafeMessage` over the EIP-712 hash, which the Safe accepts through `isValidSignature` (ERC-1271), and USDC checks it that way when the facilitator settles. The owner needs no USDC and no ETH, and signing does not use the bundler. The Safe payments on Base Sepolia are in the demo's [evidence page](https://github.com/SpaceUY/wdk-x402-demo/blob/main/docs/evidence.md).

Not validated, so not supported yet: Safes that are not deployed (their signatures are ERC-6492), Safes with more than one owner or a threshold above 1, delegation, other smart accounts, and Safes on other networks or assets.

## Limitations

<table>
  <tr>
    <td valign="top"><strong>Scope</strong></td>
    <td>x402 v2 buyer payments for EVM <code>GET</code> requests with the <code>exact</code> scheme and EIP-3009. <code>POST</code>, <code>upfront</code>, and <code>escrow</code> are outside the current scope. Reconciliation is invoked by payment ID; automatic startup reconciliation and a durable audit queue are outside the current scope.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Assets and networks</strong></td>
    <td>Applications configure the EVM networks and asset catalog; assets missing from the configured catalog are rejected with <code>UNSUPPORTED_ASSET</code>. Only test USDC on Base Sepolia was tested end to end. USD₮0 was <strong>not</strong> tested.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Policies skipped by a middleware</strong></td>
    <td>A WDK middleware registered before <code>WdkPolicies.attach</code> that returns a new object, instead of modifying the account in place, hides the helper Core uses to build the protocol. <code>getX402Protocol</code> then runs on the raw account and neither <code>authorizePayment</code> nor <code>signTypedData</code> is evaluated. Register such a middleware after <code>attach</code>, or have it modify the account. Documented in the <a href="https://github.com/SpaceUY/wdk-policies#x402-payments"><code>wdk-policies</code> README</a>.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Daily budget trusts the caller</strong></td>
    <td>Each payment is booked on the UTC day of the moment of signing (the intent's <code>validAfter</code> plus its 600 s margin), which whoever calls <code>authorizePayment</code> provides; the module does not compare it with its own clock. <code>client.fetch</code> takes it from the device clock. Code that calls <code>authorizePayment</code> directly can book a payment on another day.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Daily budget at the edge between two days</strong></td>
    <td>A payment counts on the UTC day it is signed, but the authorization stays valid after that. Around midnight, the cap can be moved over the edge between two days by at most <code>maxValiditySeconds</code> plus 10 minutes (the clock margin of <code>validAfter</code>).</td>
  </tr>
  <tr>
    <td valign="top"><strong>Origin comes from the caller</strong></td>
    <td>With <code>client.fetch</code>, the origin checked against <code>allowedOrigins</code> is the one of the requested URL after parsing, and both requests go to that normalized URL (<code>new URL(url).href</code>). Code that calls <code>authorizePayment</code> directly reports <code>intent.origin</code> itself, like <code>validAfter</code>; the module compares it as text. Only <code>createX402Client</code> checks at creation that each entry is written as <code>URL.origin</code>.</td>
  </tr>
  <tr>
    <td valign="top"><strong>One signature per <code>paymentId</code>, per store</strong></td>
    <td>A new <code>paymentId</code> for the same resource pays again. Processes with separate stores do not see each other's attempts, and the in-memory store forgets everything on restart.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Accounts</strong></td>
    <td>EOAs and a deployed 1-of-1 Safe were tested; how each was validated (standalone, native, with policies) is in <a href="#supported-accounts">Supported accounts</a>. Undeployed Safes, multi-owner Safes, delegation and other smart accounts were not.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Forks not published</strong></td>
    <td>The native way installs them from tarballs. The lockfile of <code>wdk</code> and <code>wdk-policies</code> points to the registry's <code>wdk-wallet</code>, which has no <code>X402Protocol</code>: until they are published, <code>npm ci</code> and <code>npm test</code> in those forks pass only after installing the tarballs first.</td>
  </tr>
  <tr>
    <td valign="top"><strong>One wallet copy</strong></td>
    <td>Core finds the base class with <code>instanceof</code>: with two copies of <code>@tetherto/wdk-wallet</code> it fails silently. <code>npm run check:single-wallet</code> in the demo guards against this.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Policy error name</strong></td>
    <td>Detecting a denial depends on <code>error.name === 'PolicyViolationError'</code>. If it is renamed upstream, the authorizer breaks.</td>
  </tr>
  <tr>
    <td valign="top"><strong><code>wdk-policies</code> status</strong></td>
    <td>Tether's documentation marks <code>wdk-policies</code> as experimental and not production-ready. The native way inherits that status.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Runtimes</strong></td>
    <td>Node <code>^22.21</code> or <code>&gt;=24.9</code>: the requirement comes from <code>bare-module-lexer</code>, a dependency of the WDK packages (the module does not set <code>engines</code>). The native protocol smoke test runs on Node and Bare; the full HTTP client does not run on Bare yet. Mobile environments have not been tested.</td>
  </tr>
  <tr>
    <td valign="top"><strong>Public RPC</strong></td>
    <td>The balance is read over RPC. With Base Sepolia's public RPC, one run with a freshly funded account returned <code>NO_FUNDED_NETWORK</code>; the next one worked. The cause was not determined. That RPC (<code>https://sepolia.base.org</code>) also answers <code>eth_getLogs</code> only for ranges of up to 200 blocks, so <code>createRpcChainView</code> searches newest first in pages of <code>logPageBlocks</code> (200 by default) and up to <code>lookbackBlocks</code> back (50,000 by default, about 2.8 hours on Base). A <code>pending</code> payment whose authorization was used before that stays <code>pending</code>, with its budget reserved and the reason "The authorization is used but no matching transfer was found". To close it, create the chain view with a larger <code>lookbackBlocks</code> and reconcile again (a search that finds nothing makes up to <code>lookbackBlocks / logPageBlocks</code> log requests, 250 by default), or close it in your own store after checking the transaction.</td>
  </tr>
</table>

<details>
<summary><strong>Open decisions for Tether</strong></summary>

<br>

| # | Topic | Proposal |
|---|---|---|
| 1 | Names | `X402Protocol`, `authorizePayment(request)`, `getX402Protocol(label)` |
| 2 | Building on the governed account | For `x402`, `_buildProtocol` always uses the governed account, even with global registration |
| 3 | Policy error contract | Keep `PolicyViolationError` as a stable name, or expose a more robust way to detect it |
| 4 | Types and packaging | `@tetherto/wdk-wallet` as an optional peer; only the `.d.ts` files of touched files are committed |
| 5 | Publishing order | Order of publication of `wdk-wallet`, `wdk`, and `wdk-policies`, and updating the lockfiles |
| 6 | Asset catalog | Add USD₮0 and the Plasma and Stable networks |
| 7 | Policy coverage | Include x402 among the documented operations and review the `simulate` mirror |
| 8 | Vulnerabilities in the `ws` ← `ethers` chain | They require a major version change from Tether |

</details>

## Pinned versions

| Package | Version |
|---|---|
| `@x402/core` | `2.33.0` |
| `@tetherto/wdk-wallet` (fork, optional peer) | `1.0.0-beta.28` |
| `@tetherto/wdk` (fork) | `1.0.0-beta.24` |
| `@tetherto/wdk-policies` (fork) | `1.0.0-beta.3` |
| `@tetherto/wdk-wallet-evm` (npm) | `1.0.0-beta.29` |
| `@tetherto/wdk-wallet-evm-erc-4337` (npm, tested for Safe accounts; not a dependency) | `1.0.0-beta.30` |

## Team

<p>
  Built by <strong>SpaceDev</strong>. Testnet and test wallets only (Base Sepolia). This is not an official Tether
  package.
</p>
