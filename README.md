# wdk-protocol-x402-evm

> Status: first draft. This repo only defines the structure and the idea. Nothing is implemented yet.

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

The demo lives in a separate repo, `wdk-x402-demo`. It has a small fake API that charges for `GET /report`, a SQLite store, and two scripts, `manual.ts` and `with-module.ts`. They do the same thing, one by hand and one with this module, so we can compare them.

## Where the code is

Every function is a placeholder that throws `Not implemented`, with a `TODO` that names the task that fills it in.

## First goal

Pay 0.02 test USDC on Base Sepolia (a test network, no real money).
