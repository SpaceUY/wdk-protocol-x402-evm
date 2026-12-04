// Fake X402Account: configurable token balances and a counter of signatures asked.

/**
 * @param {{ address?: string, balances?: Record<string, bigint>, signError?: Error }} [options]
 * Balances by token contract (lowercase). With `signError`, signTypedData throws it and makes no signature.
 */
export function createFakeAccount ({ address = '0x' + 'aa'.repeat(20), balances = {}, signError } = {}) {
  const state = { signatures: 0, signCalls: 0, balanceReads: 0, typedData: [] }

  return {
    state,
    getAddress: async () => address,
    getTokenBalance: async (token) => {
      state.balanceReads++
      return balances[token.toLowerCase()] ?? 0n
    },
    signTypedData: async (typedData) => {
      state.signCalls++
      state.typedData.push(typedData)
      if (signError) throw signError
      state.signatures++
      return '0x' + 'ab'.repeat(65)
    }
  }
}
