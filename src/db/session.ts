import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { registerTypes } from "pgvector/pg";

export function isConnectionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("Connection terminated") ||
    msg.includes("connection closed") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ECONNREFUSED") ||
    msg.includes("ETIMEDOUT") ||
    msg.includes("Client has encountered a connection error") ||
    msg.includes("Cannot use a pool after calling end")
  );
}

/** Postgres client with reconnect + retry for long-running backfills (e.g. Neon pooler timeouts). */
export class DbSession {
  private client: pg.Client | null = null;
  db!: NodePgDatabase;

  constructor(private readonly connectionString: string) {}

  async connect(): Promise<void> {
    await this.disconnect();

    const client = new pg.Client({
      connectionString: this.connectionString,
      keepAlive: true,
    });
    client.on("error", (err) => {
      console.warn("Postgres client error (will reconnect on next query):", err.message);
    });

    await client.connect();
    await registerTypes(client);
    this.client = client;
    this.db = drizzle(client);
  }

  async disconnect(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.end();
    } catch {
      // already closed
    }
    this.client = null;
  }

  async reconnect(): Promise<void> {
    console.log("Reconnecting to database...");
    await this.connect();
  }

  async withRetry<T>(fn: (db: NodePgDatabase) => Promise<T>, maxAttempts = 3): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await fn(this.db);
      } catch (err) {
        lastError = err;
        if (isConnectionError(err) && attempt < maxAttempts) {
          console.warn(`Database error (attempt ${attempt}/${maxAttempts}), retrying...`);
          await this.reconnect();
          continue;
        }
        throw err;
      }
    }
    throw lastError;
  }
}
