import { expect, onTestFinished } from "vitest";
import { Client, type ClientOptions } from "../lib/client.js";
import { Dalli } from "../lib/dalli.js";

Dalli.setLogger({ debug() {}, info() {}, warn() {}, error() {} } as never);

export const MEMCACHE_SERVERS = process.env.MEMCACHE_SERVERS ?? "127.0.0.1:11211";

export const isMemcachedConfigured = process.env.MEMCACHE_SERVERS != null;

const decoder = new TextDecoder();

export function bytes(value: unknown): unknown {
  return value instanceof Uint8Array ? decoder.decode(value) : value;
}

export function isValidCas(cas: unknown): boolean {
  return typeof cas === "number" && Number.isInteger(cas) && cas > 0;
}

export const isOpCasSucceeds = isValidCas;
export const isOpReplaceSucceeds = isValidCas;
export const isOpAddsetSucceeds = isValidCas;

export async function memcachedPersistent(
  clientOptions: ClientOptions,
  block: (dc: Client) => Promise<void>,
): Promise<void> {
  const dc = new Client(MEMCACHE_SERVERS, clientOptions);
  try {
    await block(dc);
  } finally {
    await dc.close();
  }
}

export function singleServerClient(clientOptions: ClientOptions = {}): Client {
  const client = new Client(MEMCACHE_SERVERS.split(",")[0], clientOptions);
  onTestFinished(() => client.close());
  return client;
}

export async function assertError(
  error: new (...args: never[]) => Error,
  regexp: RegExp | null,
  block: () => unknown,
): Promise<void> {
  let ex: unknown = null;
  try {
    await block();
  } catch (e) {
    ex = e;
  }
  expect(ex).toBeInstanceOf(error);

  expect((ex as Error).message).toMatch(regexp ?? /(?:)/);
}
