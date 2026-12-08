// Owner: Dev 2 (D1).

import { PaymentError } from '../errors.js'

/** @typedef {import('../types.js').NetworkId} NetworkId */
/** @typedef {import('../authorization/create-authorizer.js').Authorizer} Authorizer */
/** @typedef {import('../authorization/create-authorizer.js').AuthorizeRequest} AuthorizeRequest */
/** @typedef {import('../authorization/create-authorizer.js').AuthorizeResult} AuthorizeResult */

/**
 * @typedef {Object} NativeNetworkConfig
 * @property {NetworkId} network
 * @property {() => Promise<{ getX402Protocol: (label: string) => { authorizePayment: (request: AuthorizeRequest) => Promise<unknown> } }>} getAccount
 */

/**
 * @param {{ networks: NativeNetworkConfig[], label: string }} config
 * @returns {Authorizer}
 */
export function createNativeAuthorizer ({ networks, label }) {
  return {
    async authorizePayment (request) {
      const { network } = request.intent
      const configured = networks.find((candidate) => candidate.network === network)
      if (!configured) throw new Error(`No account is configured for the network ${network}`)
      const account = await configured.getAccount()

      let protocol
      try {
        protocol = account.getX402Protocol(label)
      } catch (cause) {
        return { status: 'rejected', error: new PaymentError('PROTOCOL_UNAVAILABLE', 'The x402 protocol is not registered on the account', { cause }) }
      }

      try {
        return /** @type {AuthorizeResult} */ (await protocol.authorizePayment(request))
      } catch (error) {
        if (/** @type {Error} */ (error)?.name === 'PolicyViolationError') {
          return { status: 'rejected', error: new PaymentError('POLICY_DENIED', 'A policy denied the payment', { cause: error }) }
        }
        throw error
      }
    }
  }
}
