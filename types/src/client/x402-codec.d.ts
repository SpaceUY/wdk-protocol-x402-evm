/**
 * Creates one codec. The client creates one per attempt; it keeps no state, so attempts never share any.
 * @returns {X402Codec}
 */
export function createX402Codec(): X402Codec;
export type SdkRequirements = import("@x402/core/types").PaymentRequirements;
export type NetworkId = import("../types.js").NetworkId;
export type PaymentIntent = import("../types.js").PaymentIntent;
export type TypedData = import("../types.js").TypedData;
/**
 * One payment option from a 402, already normalized. Amount in minimum units.
 */
export type X402Option = {
    scheme: string;
    network: NetworkId;
    /**
     * Token contract address.
     */
    asset: string;
    amount: bigint;
    payTo: string;
    maxTimeoutSeconds: number;
    /**
     * Untouched option, for the codec only.
     */
    raw: unknown;
};
export type X402Offer = {
    x402Version: number;
    accepts: X402Option[];
};
export type X402Receipt = {
    success: boolean;
    network: NetworkId;
    payer: string;
    txHash?: string;
};
export type X402Codec = {
    /**
     * Reads the 402.
     */
    readOffer: (response: Response) => Promise<X402Offer>;
    /**
     * Returns the headers for the authorized retry. `sign` is the only way to get a signature.
     */
    buildPayment: (args: {
        option: X402Option;
        intent: PaymentIntent;
        sign: (typedData: TypedData) => Promise<string>;
    }) => Promise<Record<string, string>>;
    /**
     * Null when the receipt is missing.
     */
    readReceipt: (response: Response) => Promise<X402Receipt | null>;
};
