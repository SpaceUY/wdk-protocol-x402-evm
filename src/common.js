// Shared by more than one module.

// The validity of an authorization starts this many seconds in the past to absorb clock skew with the chain.
// shortcut: fixed value; make it a config option if a deployment needs another one.
export const CLOCK_SKEW_SECONDS = 10

export const sameAddress = (/** @type {string} */ a, /** @type {string} */ b) => a.toLowerCase() === b.toLowerCase()
