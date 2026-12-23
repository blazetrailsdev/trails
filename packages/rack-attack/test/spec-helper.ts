import "@blazetrails/activesupport/testing/autorun";
import "@blazetrails/activesupport";
import "@blazetrails/actionpack";
import { Builder, Lint, type MockResponse, type RackEnv } from "@blazetrails/rack";
import type { Request } from "@blazetrails/rack";
import { Session } from "@blazetrails/rack-test";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat";
import { afterEach, beforeEach, expect, it } from "vitest";

import { Attack } from "../lib/index.js";

await Attack.loadPath.dalli();
await Attack.loadPath.redis();
await Attack.loadPath.connection_pool();

let session: Session | null = null;

export function app(): ReturnType<Builder["toApp"]> {
  return new Builder(null, {}, (b: Builder) => {
    b.use(Lint);
    b.use(Attack);
    b.use(Attack);
    b.use(Lint);

    b.run((_env: RackEnv) => [200, {}, ["Hello World"]]);
  }).toApp();
}

const currentSession = (): Session => (session ??= new Session(app()));

export const get = (uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> =>
  currentSession().get(uri, params, env);
export const post = (uri: string, params: unknown = {}, env: RackEnv = {}): Promise<MockResponse> =>
  currentSession().post(uri, params, env);
export const lastResponse = (): MockResponse => currentSession().lastResponse();
export const lastRequest = (): Request => currentSession().lastRequest();

beforeEach(async () => {
  session = null;
  const Trails = (TopLevel as { Trails?: { cache?: { clear?(): Promise<unknown> } | null } })
    .Trails;
  if (
    Trails !== undefined &&
    rbObjRespondTo(Trails, "cache") &&
    rbObjRespondTo(Trails.cache, "clear")
  ) {
    await Trails.cache!.clear!();
  }
});

afterEach(() => {
  Attack.clearConfiguration();
  (Attack as unknown as { _cache: null })._cache = null;
});

export function itAllowsOkRequests(): void {
  it("must allow ok requests", async () => {
    await get("/", {}, { REMOTE_ADDR: "127.0.0.1" });

    expect(lastResponse().status).toEqual(200);
    expect(lastResponse().body).toEqual("Hello World");
  });
}
