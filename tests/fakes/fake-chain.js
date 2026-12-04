// Fake ChainView with configurable answers and call counters. Each answer is a value or a function:
// a function may throw (or return different things per call) to emulate a timeout or a moving chain.
// Change `answers` between reconciliations to emulate the chain advancing.

const answer = (value, query) => (typeof value === 'function' ? value(query) : value)

/**
 * @param {{ used?: any, transfer?: any, timestamp?: any }} [initial]
 */
export function createFakeChain ({ used = false, transfer = { matches: false }, timestamp = 0 } = {}) {
  const answers = { used, transfer, timestamp }
  const calls = { isAuthorizationUsed: 0, findTransfer: 0, getConfirmedTimestamp: 0 }
  const queries = { isAuthorizationUsed: [], findTransfer: [], getConfirmedTimestamp: [] }
  const total = () => calls.isAuthorizationUsed + calls.findTransfer + calls.getConfirmedTimestamp

  const record = (name, query) => {
    calls[name]++
    queries[name].push(query)
  }

  return {
    answers,
    calls,
    queries,
    total,
    isAuthorizationUsed: async (query) => {
      record('isAuthorizationUsed', query)
      return answer(answers.used, query)
    },
    findTransfer: async (query) => {
      record('findTransfer', query)
      return answer(answers.transfer, query)
    },
    getConfirmedTimestamp: async (network) => {
      record('getConfirmedTimestamp', network)
      return answer(answers.timestamp, network)
    }
  }
}
