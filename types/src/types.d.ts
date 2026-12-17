/**
 * Network id in CAIP-2 format, e.g. 'eip155:84532' (Base Sepolia).
 */
export type NetworkId = string;
/**
 * One supported token on one network. The catalog is a plain array of these.
 */
export type AssetInfo = {
    network: NetworkId;
    /**
     * Token contract address.
     */
    contract: string;
    /**
     * Same value across networks for the same money, e.g. 'USDC'.
     */
    logicalAsset: string;
    decimals: number;
    /**
     * Domain the token expects in EIP-3009.
     */
    eip712Domain: {
        name: string;
        version: string;
    };
};
/**
 * Minimal WDK account the module needs. The app owns the wallet and its keys.
 */
export type X402Account = {
    getAddress: () => Promise<string>;
    getTokenBalance: (token: string) => Promise<bigint>;
    /**
     * Governed by Core policies.
     */
    signTypedData: (typedData: TypedData) => Promise<string>;
};
export type NetworkConfig = {
    network: NetworkId;
    getAccount: () => Promise<X402Account>;
};
export type TypedData = {
    domain: Record<string, unknown>;
    types: Record<string, Array<{
        name: string;
        type: string;
    }>>;
    primaryType: string;
    message: Record<string, unknown>;
};
/**
 * App rules. Amounts are bigint in minimum units (0.02 USDC = 20_000n).
 */
export type Rules = {
    allowedOrigins: string[];
    allowedRecipients: string[];
    /**
     * By logical asset.
     */
    maxPerPayment: Record<string, bigint>;
    /**
     * Required: whole seconds above 0, or creation throws INVALID_CONFIG.
     */
    maxValiditySeconds: number;
};
export type BudgetConfig = {
    /**
     * Stable per app scope (`budgetId`).
     */
    id: string;
    /**
     * By logical asset, per UTC day.
     */
    dailyLimits: Record<string, bigint>;
    store: SpendStore;
};
/**
 * Flat object handed to the authorizer and to policies. No URL, Headers, SDK or AbortSignal inside.
 */
export type PaymentIntent = {
    paymentId: string;
    method: "GET";
    /**
     * Origin of the effective first request, never the one declared by the offer.
     */
    origin: string;
    path: string;
    x402Version: 2;
    scheme: "exact";
    network: NetworkId;
    /**
     * Token contract address.
     */
    asset: string;
    /**
     * Logical asset, e.g. 'USDC'.
     */
    assetId: string;
    payer: string;
    payTo: string;
    amount: bigint;
    /**
     * Unix seconds.
     */
    validAfter: number;
    /**
     * Unix seconds.
     */
    validBefore: number;
    /**
     * 0x-prefixed 32 bytes.
     */
    nonce: string;
};
export type SpendStatus = "pending" | "settled" | "rejected" | "released";
/**
 * Proof used to close an attempt.
 */
export type Evidence = {
    kind: "settlement" | "rejected_before_signing" | "expired_unsettled";
    txHash?: string;
    /**
     * A PaymentErrorCode when kind is 'rejected_before_signing'.
     */
    code?: string;
    detail?: string;
    /**
     * Only on settlement: the seller's receipt, or the chain. Without it, the settlement is not verified on-chain.
     */
    source?: "seller" | "chain";
};
/**
 * What the store persists per attempt.
 */
export type SpendEntry = {
    budgetId: string;
    paymentId: string;
    /**
     * Stable hash of method + normalized URL.
     */
    fingerprint: string;
    /**
     * 'YYYY-MM-DD' of the authorization. Later confirmation keeps this day.
     */
    utcDay: string;
    network: NetworkId;
    assetId: string;
    contract: string;
    amount: bigint;
    payer: string;
    payTo: string;
    validAfter: number;
    validBefore: number;
    nonce: string;
    status: SpendStatus;
    evidence?: Evidence;
    /**
     * Why the attempt is still pending, from the last client or reconcile run.
     */
    reason?: string;
};
export type SpendKey = {
    budgetId: string;
    paymentId: string;
};
export type ReserveLimits = {
    /**
     * For the logical asset of the entry.
     */
    dailyLimit: bigint;
    /**
     * Token balance read from the chain before reserving.
     */
    observedBalance: bigint;
};
export type ReserveResult = {
    outcome: "won";
    entry: SpendEntry;
} | {
    outcome: "existing";
    entry: SpendEntry;
} | {
    outcome: "conflict";
    entry: SpendEntry;
} | {
    outcome: "limit_exceeded";
    code: "DAILY_BUDGET_EXCEEDED" | "NO_FUNDED_NETWORK";
};
/**
 * Owned by the app. Every transition is atomic and idempotent.
 * `reservePending` is one atomic step: look up the key, check the limits and insert if absent
 * (e.g. a unique key on budgetId + paymentId), so simultaneous calls with the same key get exactly one `won`.
 */
export type SpendStore = {
    get: (key: SpendKey) => Promise<SpendEntry | null>;
    /**
     * Open reservations, including previous days.
     */
    getReserved: (query: {
        payer: string;
        network: NetworkId;
        asset: string;
    }) => Promise<bigint>;
    reservePending: (entry: Omit<SpendEntry, "status" | "evidence">, limits: ReserveLimits) => Promise<ReserveResult>;
    /**
     * pending -> settled
     */
    confirm: (key: SpendKey, evidence: Evidence) => Promise<SpendEntry>;
    /**
     * pending -> rejected | released, by evidence.kind
     */
    release: (key: SpendKey, evidence: Evidence) => Promise<SpendEntry>;
    /**
     * Records why a pending attempt is still pending. A closed entry is returned as it is.
     */
    notePending: (key: SpendKey, reason: string) => Promise<SpendEntry>;
    /**
     * settled without source 'chain' -> same status, evidence replaced by the chain's (source 'chain'). Any other entry is returned as it is.
     */
    verifySettlement: (key: SpendKey, evidence: Evidence) => Promise<SpendEntry>;
};
export type PaymentEvent = {
    type: "rejected" | "signed" | "pending" | "settled" | "released";
    paymentId: string;
    network?: NetworkId;
    assetId?: string;
    amount?: bigint;
    code?: string;
    txHash?: string;
    /**
     * Why the payment is pending; never carries the URL.
     */
    reason?: string;
};
/**
 * Result of client.fetch and client.payments.reconcile.
 */
export type PaymentResult = {
    status: "free";
    response: Response;
} | {
    status: "settled";
    paymentId: string;
    payment: Omit<PaymentIntent, "origin" | "path"> & {
        origin?: string;
        path?: string;
    };
    txHash?: string;
    response?: Response;
} | {
    status: "pending";
    paymentId: string;
    reason: string;
} | {
    status: "rejected";
    paymentId: string;
    error: import("./errors.js").PaymentError;
} | {
    status: "released";
    paymentId: string;
    evidence: Evidence;
};
/**
 * Read-only chain access used to settle or release an uncertain attempt.
 */
export type ChainView = {
    /**
     * EIP-3009 `authorizationState`.
     */
    isAuthorizationUsed: (q: {
        network: NetworkId;
        contract: string;
        payer: string;
        nonce: string;
    }) => Promise<boolean>;
    /**
     * Transfer evidence matching payer, recipient and amount. `canceled`: the payer canceled the authorization (EIP-3009 AuthorizationCanceled); never true with `matches`.
     */
    findTransfer: (q: {
        network: NetworkId;
        contract: string;
        payer: string;
        payTo: string;
        amount: bigint;
        nonce: string;
        txHash?: string;
    }) => Promise<{
        matches: boolean;
        canceled?: boolean;
        txHash?: string;
    }>;
    /**
     * Unix seconds at the configured confirmation level. Never the local clock.
     */
    getConfirmedTimestamp: (network: NetworkId) => Promise<number>;
};
