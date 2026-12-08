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
    constructor(account: import("@tetherto/wdk-wallet").IWalletAccount, config: X402ProtocolEvmConfig);
    /**
     * @private
     * @type {Authorizer}
     */
    private _authorizer;
    /**
     * @param {AuthorizeRequest} request
     * @returns {Promise<AuthorizeResult>}
     */
    authorizePayment(request: AuthorizeRequest): Promise<AuthorizeResult>;
}
export type NetworkId = import("../types.js").NetworkId;
export type AssetInfo = import("../types.js").AssetInfo;
export type Rules = import("../types.js").Rules;
export type BudgetConfig = import("../types.js").BudgetConfig;
export type Authorizer = import("../authorization/create-authorizer.js").Authorizer;
export type AuthorizeRequest = import("../authorization/create-authorizer.js").AuthorizeRequest;
export type AuthorizeResult = import("../authorization/create-authorizer.js").AuthorizeResult;
export type X402ProtocolEvmConfig = {
    network: NetworkId;
    assets: AssetInfo[];
    rules: Rules;
    budget: BudgetConfig;
};
import { X402Protocol } from '@tetherto/wdk-wallet/protocols';
