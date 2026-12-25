declare module "virtual:trails-starters" {
  const starters: Record<string, () => Promise<import("./engines.ts").Starter>>;
  export default starters;
}

declare module "@rails/actioncable/src" {
  export const adapters: { WebSocket: typeof WebSocket };
}

declare module "@hotwired/turbo-rails";

declare module "wasm-vips" {
  export interface Vips {
    Image: { new (): object; prototype: object };
    FS: {
      readFile(path: string): Uint8Array;
      writeFile(path: string, data: Uint8Array): void;
      unlink(path: string): void;
      createPath(parent: string, path: string): void;
    };
  }
  export default function (options?: Record<string, unknown>): Promise<Vips>;
}
