// Shared by more than one module.

import { PaymentError } from './errors.js'

// The validity of an authorization starts this many seconds before signing, so a device clock that is
// up to this much ahead of the chain still signs a valid authorization. Same margin as the x402 SDK v1.
// shortcut: fixed value; make it a config option if a deployment needs another one.
export const CLOCK_SKEW_SECONDS = 600

export const sameAddress = (/** @type {string} */ a, /** @type {string} */ b) => a.toLowerCase() === b.toLowerCase()

// Signers reject other spellings (wrong checksum, `0X`), and by then the budget is already reserved.
export const isAddress = (/** @type {unknown} */ value) => typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value)

/**
 * A limit of the wrong type compares as never exceeded and switches the cap off, so it fails at startup.
 * Malformed allow lists also fail here instead of with a TypeError when paying.
 * @param {import('./types.js').Rules} rules
 * @param {import('./types.js').BudgetConfig} budget
 */
export function assertLimits (rules, budget) {
  if (!Array.isArray(rules?.allowedRecipients) || !rules.allowedRecipients.every(isAddress)) {
    throw new PaymentError('INVALID_CONFIG', 'rules.allowedRecipients must be an array of 0x addresses with 40 hex characters')
  }
  if (!Array.isArray(rules.allowedOrigins)) throw new PaymentError('INVALID_CONFIG', 'rules.allowedOrigins must be an array')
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
