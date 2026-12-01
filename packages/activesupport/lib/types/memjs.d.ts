declare module "memjs" {
  export class Client {
    static create(serversStr?: string, options?: Record<string, unknown>): Client;
    options: Record<string, unknown>;
    servers: { host: string; port: number }[];
    get(key: string): Promise<{ value: Buffer | null; flags: unknown }>;
    set(
      key: string,
      value: string | Uint8Array,
      options?: { expires?: number | null },
    ): Promise<boolean>;
    add(
      key: string,
      value: string | Uint8Array,
      options?: { expires?: number | null },
    ): Promise<boolean>;
    delete(key: string): Promise<boolean>;
    increment(
      key: string,
      amount: number,
      options?: { initial?: number; expires?: number },
    ): Promise<{ success: boolean | null; value: number | null }>;
    decrement(
      key: string,
      amount: number,
      options?: { initial?: number; expires?: number },
    ): Promise<{ success: boolean | null; value: number | null }>;
    flush(): Promise<unknown>;
    stats(
      callback: (err: Error | null, server: string, stats: Record<string, string> | null) => void,
    ): void;
    quit(): void;
    close(): void;
  }
}
