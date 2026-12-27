import type { Client, ClientConfig } from 'pg';
export const PG_PORT: number;
export function startCluster(): void;
export function stopCluster(): void;
export function conn(database?: string): ClientConfig;
export function resetDatabase(database?: string, opts?: { until?: string }): Promise<Client>;
