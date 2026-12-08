// Owner: Dev 2 (D1).

import { X402Protocol } from '@tetherto/wdk-wallet/protocols'
import { createAuthorizer } from '../authorization/create-authorizer.js'

/** @typedef {import('../types.js').NetworkId} NetworkId */
/** @typedef {import('../types.js').AssetInfo} AssetInfo */
/** @typedef {import('../types.js').Rules} Rules */
/** @typedef {import('../types.js').BudgetConfig} BudgetConfig */
/** @typedef {import('../authorization/create-authorizer.js').Authorizer} Authorizer */
/** @typedef {import('../authorization/create-authorizer.js').AuthorizeRequest} AuthorizeRequest */
/** @typedef {import('../authorization/create-authorizer.js').AuthorizeResult} AuthorizeResult */

/**
 * @typedef {Object} X402ProtocolEvmConfig
 * @property {NetworkId} network
 * @property {AssetInfo[]} assets
 * @property {Rules} rules
 * @property {BudgetConfig} budget
 */

export class X402ProtocolEvm extends X402Protocol {
  /**
   * @param {import('@tetherto/wdk-wallet').IWalletAccount} account
   * @param {X402ProtocolEvmConfig} config
   */
  constructor (account, config) {
    super(account, config)
    const { network, assets, rules, budget } = config
    const signer = /** @type {import('../types.js').X402Account} */ (/** @type {unknown} */ (account))

    /**
     * @private
     * @type {Authorizer}
     */
    this._authorizer = createAuthorizer({ networks: [{ network, getAccount: async () => signer }], assets, rules, budget })
  }

  /**
   * @param {AuthorizeRequest} request
   * @returns {Promise<AuthorizeResult>}
   */
  async authorizePayment (request) {
    return this._authorizer.authorizePayment(request)
  }
}
