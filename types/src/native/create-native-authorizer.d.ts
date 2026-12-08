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
export function createNativeAuthorizer({ networks, label }: {
    networks: NativeNetworkConfig[];
    label: string;
}): Authorizer;
export type NetworkId = import("../types.js").NetworkId;
export type Authorizer = import("../authorization/create-authorizer.js").Authorizer;
export type AuthorizeRequest = import("../authorization/create-authorizer.js").AuthorizeRequest;
export type AuthorizeResult = import("../authorization/create-authorizer.js").AuthorizeResult;
export type NativeNetworkConfig = {
    network: NetworkId;
    getAccount: () => Promise<{
        getX402Protocol: (label: string) => {
            authorizePayment: (request: AuthorizeRequest) => Promise<unknown>;
        };
    }>;
};
