import "./support/strict-warnings.js";
import { once } from "node:events";
import { connect } from "node:net";
import { expect, onTestFinished } from "vitest";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { Client, type ClientOptions } from "../lib/client.js";
import { Dalli } from "../lib/dalli.js";
import type { Base } from "../lib/protocol/base.js";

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

export function twoServerClient(clientOptions: ClientOptions = {}): Client {
  const server = MEMCACHE_SERVERS.split(",")[0];
  const port = server.slice(server.lastIndexOf(":") + 1);
  const client = new Client(`localhost:${port},127.0.0.1:${port}`, clientOptions);
  onTestFinished(() => client.close());
  return client;
}

export async function storeUndeserializable(key: string): Promise<string> {
  const [host, port] = MEMCACHE_SERVERS.split(",")[0].split(":");
  const sock = connect(Number(port), host);
  sock.write(`set ${key} 1 0 7\r\ngarbage\r\n`);
  const [reply] = await once(sock, "data");
  sock.destroy();
  return String(reply);
}

export function socks(client: Client): unknown[] {
  return client["ring"]().servers.map((s: Base) => s["_connectionManager"].sock);
}

export async function stubRequest(
  server: Base,
  request: (original: Base["request"], opkey: string, ...args: unknown[]) => Promise<unknown>,
  block: () => Promise<void>,
): Promise<void> {
  const original = server.request.bind(server);
  server.request = (opkey, ...args) => request(original, opkey, ...args);
  try {
    await block();
  } finally {
    delete (server as { request?: unknown }).request;
  }
}

export async function setAll(dc: Client, hash: Record<string, unknown>): Promise<void> {
  for (const [k, v] of Object.entries(hash)) await dc.set(k, v);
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

export async function withNilLogger(block: () => Promise<void>): Promise<void> {
  const old = Dalli.logger();
  Dalli.setLogger(new Logger(null));
  try {
    await block();
  } finally {
    Dalli.setLogger(old);
  }
}

type MultiGet = (dc: Client, keys: string[]) => Promise<Map<string, unknown>>;

export async function collectYields(
  block: (results: [string, unknown][]) => Promise<unknown>,
): Promise<Map<string, unknown>> {
  const results: [string, unknown][] = [];
  await block(results);
  return new Map(results);
}

export const MULTI_GETS: Record<string, MultiGet> = {
  get_multi: async (dc, keys) => (await dc.getMulti(keys))!,
  "get_multi with a block": (dc, keys) =>
    collectYields((results) => dc.getMulti(keys, (k, v) => results.push([k, v]))),
  get_multi_cas: async (dc, keys) =>
    new Map([...(await dc.getMultiCas(keys))!].map(([k, [v]]) => [k, v])),
  "get_multi_cas with a block": (dc, keys) =>
    collectYields((results) => dc.getMultiCas(keys, (k, [v]) => results.push([k, v]))),
  get_multi_with_metadata: async (dc, keys) =>
    new Map([...(await dc.getMultiWithMetadata(keys))!].map(([k, { value }]) => [k, value])),
  "get_multi_with_metadata with a block": (dc, keys) =>
    collectYields((results) =>
      dc.getMultiWithMetadata(keys, (k, { value }) => results.push([k, value])),
    ),
};

export async function withClosedClient(
  servers: string,
  options: ClientOptions,
  block: (dc: Client) => Promise<void>,
): Promise<void> {
  const dc = new Client(servers, options);
  try {
    await block(dc);
  } finally {
    await dc.close();
  }
}

export function assertCallerKeys(
  expected: Record<string, unknown>,
  result: Map<string, unknown>,
): void {
  expect(Object.fromEntries(result)).toEqual(expected);
  for (const key of Object.keys(expected)) {
    expect(result.has(key)).toBe(true);
  }
}

export async function withOneAndTwoServers(
  options: ClientOptions,
  block: (dc: Client) => Promise<void>,
): Promise<void> {
  const server = MEMCACHE_SERVERS.split(",")[0];
  const port = server.slice(server.lastIndexOf(":") + 1);
  await withClosedClient(server, options, block);
  await withClosedClient(`localhost:${port},127.0.0.1:${port}`, options, block);
}
