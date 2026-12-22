declare module "virtual:trails-package-urls" {
  const urls: Record<string, string>;
  export default urls;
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
