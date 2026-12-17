/**
 * A limit of the wrong type compares as never exceeded and switches the cap off, so it fails at startup.
 * Malformed allow lists also fail here instead of with a TypeError when paying.
 * @param {import('./types.js').Rules} rules
 * @param {import('./types.js').BudgetConfig} budget
 */
export function assertLimits(rules: import("./types.js").Rules, budget: import("./types.js").BudgetConfig): void;
export const CLOCK_SKEW_SECONDS: 600;
export function sameAddress(a: string, b: string): boolean;
export function isHex(value: unknown, bytes?: number): boolean;
export function isAddress(value: unknown): boolean;
export function isPolicyDenial(error: unknown): boolean;
export function findCatalogAsset(assets: import("./types.js").AssetInfo[], network: string, contract: string): import("./types.js").AssetInfo;
