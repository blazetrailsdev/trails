declare module "memjs" {
  type StoreOptions = { expires?: number | null };
  type CounterOptions = { initial?: number; expires?: number };
  type CounterResult = { success: boolean | null; value: number | null };
  export class Client {
    static create(serversStr?: string, options?: Record<string, unknown>): Client;
    servers: { host: string; port: number }[];
    get(key: string): Promise<{ value: Buffer | null; flags: unknown }>;
    set(key: string, value: string | Uint8Array, options?: StoreOptions): Promise<boolean>;
    add(key: string, value: string | Uint8Array, options?: StoreOptions): Promise<boolean>;
    delete(key: string): Promise<boolean>;
    increment(key: string, amount: number, options?: CounterOptions): Promise<CounterResult>;
    decrement(key: string, amount: number, options?: CounterOptions): Promise<CounterResult>;
    flush(): Promise<unknown>;
    stats(
      callback: (err: Error | null, server: string, stats: Record<string, string> | null) => void,
    ): void;
    close(): void;
  }
}
