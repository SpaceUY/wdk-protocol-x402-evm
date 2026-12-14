/** Business codes for a known denial. Infra errors stay plain Error and keep `cause`. */
export const PaymentErrorCode: Readonly<{
    POLICY_DENIED: "POLICY_DENIED";
    ORIGIN_NOT_ALLOWED: "ORIGIN_NOT_ALLOWED";
    RECIPIENT_NOT_ALLOWED: "RECIPIENT_NOT_ALLOWED";
    AMOUNT_ABOVE_LIMIT: "AMOUNT_ABOVE_LIMIT";
    DAILY_BUDGET_EXCEEDED: "DAILY_BUDGET_EXCEEDED";
    UNSUPPORTED_SCHEME: "UNSUPPORTED_SCHEME";
    UNSUPPORTED_ASSET: "UNSUPPORTED_ASSET";
    AUTHORIZATION_TOO_LONG: "AUTHORIZATION_TOO_LONG";
    NO_FUNDED_NETWORK: "NO_FUNDED_NETWORK";
    INTENT_MISMATCH: "INTENT_MISMATCH";
    PAYMENT_ID_CONFLICT: "PAYMENT_ID_CONFLICT";
    PROTOCOL_UNAVAILABLE: "PROTOCOL_UNAVAILABLE";
    INVALID_CONFIG: "INVALID_CONFIG";
}>;
/** @typedef {keyof typeof PaymentErrorCode} PaymentErrorCodeName */
export class PaymentError extends Error {
    /**
     * @param {PaymentErrorCodeName} code
     * @param {string} message
     * @param {{ cause?: unknown }} [options] Keep the original cause, e.g. a policy rejection.
     */
    constructor(code: PaymentErrorCodeName, message: string, options?: {
        cause?: unknown;
    });
    code: "POLICY_DENIED" | "ORIGIN_NOT_ALLOWED" | "RECIPIENT_NOT_ALLOWED" | "AMOUNT_ABOVE_LIMIT" | "DAILY_BUDGET_EXCEEDED" | "UNSUPPORTED_SCHEME" | "UNSUPPORTED_ASSET" | "AUTHORIZATION_TOO_LONG" | "NO_FUNDED_NETWORK" | "INTENT_MISMATCH" | "PAYMENT_ID_CONFLICT" | "PROTOCOL_UNAVAILABLE" | "INVALID_CONFIG";
}
export type PaymentErrorCodeName = keyof typeof PaymentErrorCode;
