import type { RackEnv } from "@blazetrails/rack";
import type { SecureSessionHash } from "@blazetrails/rack-session";
import { expect, it, vi } from "vitest";
import type { Client } from "../lib/client.js";
import { Dalli } from "../lib/rack/session/dalli.js";

const saved = async (env: RackEnv, act: (session: SecureSessionHash) => unknown) => {
  const rsd = new Dalli(async (appEnv) => {
    await act(appEnv["rack.session"] as SecureSessionHash);
    return [200, {}, []];
  });
  vi.spyOn(rsd.data as Client, "get").mockResolvedValue({ old: 1 });
  const replace = vi.spyOn(rsd.data as Client, "replace").mockResolvedValue(1);
  await rsd.call({ HTTP_COOKIE: "rack.session=abc", ...env });
  return replace.mock.calls[0]?.[1];
};

it("keeps a value written with store", async () => {
  expect(await saved({}, (session) => session.store("a", 1))).toEqual({ old: 1, a: 1 });
});

it("merges a session whose to_hash is async", async () => {
  const other = { toHash: async () => ({ a: 1 }) };
  expect(await saved({ "rack.session": other }, () => {})).toEqual({ old: 1, a: 1 });
  expect(await saved({}, (session) => session.update(other))).toEqual({ old: 1, a: 1 });
  expect(await saved({}, (session) => session.replace(other))).toEqual({ a: 1 });
});
