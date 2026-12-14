/**
 * A limit that is not a bigint compares as never exceeded and switches the cap off, so it fails at startup.
 * @param {import('./types.js').Rules} rules
 * @param {import('./types.js').BudgetConfig} budget
 */
export function assertLimits(rules: import("./types.js").Rules, budget: import("./types.js").BudgetConfig): void;
export const CLOCK_SKEW_SECONDS: 600;
export function sameAddress(a: string, b: string): boolean;
