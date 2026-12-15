// Shared by more than one module.

import { PaymentError } from './errors.js'

// The validity of an authorization starts this many seconds before signing, so a device clock that is
// up to this much ahead of the chain still signs a valid authorization. Same margin as the x402 SDK v1.
// shortcut: fixed value; make it a config option if a deployment needs another one.
export const CLOCK_SKEW_SECONDS = 600

export const sameAddress = (/** @type {string} */ a, /** @type {string} */ b) => a.toLowerCase() === b.toLowerCase()

/**
 * A limit of the wrong type compares as never exceeded and switches the cap off, so it fails at startup.
 * @param {import('./types.js').Rules} rules
 * @param {import('./types.js').BudgetConfig} budget
 */
export function assertLimits (rules, budget) {
  if (!Number.isSafeInteger(rules?.maxValiditySeconds) || rules.maxValiditySeconds <= 0) {
    throw new PaymentError('INVALID_CONFIG', 'rules.maxValiditySeconds must be a whole number of seconds above 0')
  }
  for (const [name, limits] of [['rules.maxPerPayment', rules?.maxPerPayment], ['budget.dailyLimits', budget?.dailyLimits]]) {
    if (limits === null || typeof limits !== 'object') throw new PaymentError('INVALID_CONFIG', `${name} must map each asset to a limit`)
    for (const [asset, limit] of Object.entries(limits)) {
      if (typeof limit !== 'bigint' || limit < 0n) {
        throw new PaymentError('INVALID_CONFIG', `${name}.${asset} must be a bigint in minimal units, 0 or more`)
      }
    }
  }
}
