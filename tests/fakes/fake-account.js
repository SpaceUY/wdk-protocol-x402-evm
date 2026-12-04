// Fake X402Account: configurable token balances and a counter of signatures asked.

/**
 * @param {{ address?: string, balances?: Record<string, bigint> }} [options] Balances by token contract (lowercase).
 */
export function createFakeAccount ({ address = '0x' + 'aa'.repeat(20), balances = {} } = {}) {
  const state = { signatures: 0, balanceReads: 0 }

  return {
    state,
    getAddress: async () => address,
    getTokenBalance: async (token) => {
      state.balanceReads++
      return balances[token.toLowerCase()] ?? 0n
    },
    signTypedData: async () => {
      state.signatures++
      return '0x' + 'ab'.repeat(65)
    }
  }
}
