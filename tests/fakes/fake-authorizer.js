// Fake Authorizer: reserves in the given store and signs with the given account. No rules are checked.
// `rejectWith` returns a known denial (zero signatures); `failWith` throws like an infra failure.

import { CLOCK_SKEW_SECONDS } from '../../src/common.js'
import { PaymentError } from '../../src/errors.js'

/**
 * @param {{ store: ReturnType<typeof import('./fake-spend-store.js').createFakeSpendStore>, account: ReturnType<typeof import('./fake-account.js').createFakeAccount>, budgetId?: string, rejectWith?: PaymentError, failWith?: Error }} options
 */
export function createFakeAuthorizer ({ store, account, budgetId = 'budget-1', rejectWith, failWith }) {
  const requests = []

  return {
    requests,
    authorizePayment: async (request) => {
      requests.push(request)
      if (rejectWith) return { status: 'rejected', error: rejectWith }
      if (failWith) throw failWith

      const { intent, fingerprint, observedBalance } = request
      const result = await store.reservePending({
        budgetId,
        paymentId: intent.paymentId,
        fingerprint,
        utcDay: new Date((intent.validAfter + CLOCK_SKEW_SECONDS) * 1000).toISOString().slice(0, 10),
        network: intent.network,
        assetId: intent.assetId,
        contract: intent.asset,
        amount: intent.amount,
        payer: intent.payer,
        payTo: intent.payTo,
        validAfter: intent.validAfter,
        validBefore: intent.validBefore,
        nonce: intent.nonce
      }, { dailyLimit: intent.amount, observedBalance })

      if (result.outcome === 'existing') return { status: 'existing', entry: result.entry }
      if (result.outcome !== 'won') return { status: 'rejected', error: new PaymentError('PAYMENT_ID_CONFLICT', 'The paymentId belongs to another resource') }
      return { status: 'signed', signature: await account.signTypedData(request.typedData), entry: result.entry }
    }
  }
}
