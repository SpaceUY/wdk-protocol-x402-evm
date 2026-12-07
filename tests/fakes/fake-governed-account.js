// Fake WDK account under policies, with the x402 registry of Core. `policy.denyAuthorize` / `policy.denySign` make it throw a PolicyViolationError.

import { createFakeAccount } from './fake-account.js'

class PolicyViolationError extends Error {
  constructor (operation) {
    super(`Policy denied ${operation}`)
    this.name = 'PolicyViolationError'
    this.policyId = 'test-policy'
    this.ruleName = `deny-${operation}`
  }
}

/** @param {Parameters<typeof createFakeAccount>[0]} [accountOptions] */
export function createGovernedAccount (accountOptions) {
  const inner = createFakeAccount(accountOptions)
  const policy = { denyAuthorize: false, denySign: false }
  const registry = new Map()
  const calls = { getX402Protocol: [] }

  const governed = {
    ...inner,
    signTypedData: async (typedData) => {
      if (policy.denySign) throw new PolicyViolationError('signTypedData')
      return inner.signTypedData(typedData)
    }
  }
  const subject = new Proxy(governed, {
    get: (target, property) => (typeof property === 'string' && property.startsWith('_') ? undefined : target[property])
  })

  return {
    ...governed,
    state: inner.state,
    policy,
    calls,
    registerProtocol: (label, Protocol, config) => registry.set(label, { Protocol, config }),
    getX402Protocol: (label) => {
      calls.getX402Protocol.push(label)
      const registered = registry.get(label)
      if (!registered) throw new Error(`No x402 protocol registered for label: ${label}.`)
      const protocol = new registered.Protocol(subject, registered.config)
      return {
        authorizePayment: async (request) => {
          if (policy.denyAuthorize) throw new PolicyViolationError('authorizePayment')
          return protocol.authorizePayment(structuredClone(request))
        }
      }
    }
  }
}
