/** @typedef {import('../types.js').PaymentEvent} PaymentEvent */
/**
 * Calls the app callback after the state is persisted. A failing callback never changes the payment.
 * Events must not carry the signed authorization, keys or URLs with sensitive query params.
 * @param {((event: PaymentEvent) => void | Promise<void>) | undefined} handler
 * @param {PaymentEvent} event
 * @returns {Promise<void>}
 */
export function emitPaymentEvent(handler: ((event: PaymentEvent) => void | Promise<void>) | undefined, event: PaymentEvent): Promise<void>;
export type PaymentEvent = import("../types.js").PaymentEvent;
