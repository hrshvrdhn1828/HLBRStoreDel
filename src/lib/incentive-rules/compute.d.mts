import type { IncentiveDay, Order } from '../../types';

export const DEFAULT_AFTER: number;
export const RULE_FROM: string;
export function afterOn(date: string, after?: number): number;
export function afterFrom(value: string | undefined): number;
export function istDate(d: number | string | Date): string;
export const SLABS: { upToSeconds: number; amount: number }[];
export function amountFor(deliveries: number, averageSeconds: number | null, after?: number): number;
export function computeDays(storeId: string, orders: Omit<Order, 'deliveryPasscode' | 'passcodeAttempts'>[], after?: number, immediate?: Set<string>): IncentiveDay[];
