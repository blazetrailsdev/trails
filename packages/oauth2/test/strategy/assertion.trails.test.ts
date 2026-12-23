import { Hash } from "@blazetrails/ruby-compat/hash";
import { JWT } from "@blazetrails/jwt";
import { describe, expect, it, vi } from "vitest";
import { OAuth2 } from "../../lib/oauth2.js";

describe("OAuth2::Strategy::Assertion with Hash encodingOpts", () => {
  it("reads the algorithm, key and kid", async () => {
    const client = new OAuth2.Client("abc", "def", { site: "https://api.example.com" });
    const getToken = vi.spyOn(client, "getToken").mockResolvedValue(null);
    const encodingOpts = new Hash().update({ algorithm: "HS256", key: "secret", kid: "k1" });

    await client.assertion().getToken({ iss: "me" }, encodingOpts as never);

    const { assertion } = getToken.mock.calls[0][0] as { assertion: string };
    const [payload, header] = JWT.decode(assertion, "secret", true, { algorithm: "HS256" });
    expect(payload).toEqual({ iss: "me" });
    expect(header).toMatchObject({ alg: "HS256", kid: "k1" });
  });
});
