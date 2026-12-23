import "@blazetrails/activesupport/testing/autorun";
import { describe, expect, it } from "vitest";
import { ActionController, ActionDispatch } from "@blazetrails/actionpack";
import { TestSession } from "@blazetrails/actionpack/testing";
import { TokenVerifier } from "../lib/trails-csrf-protection.js";

const session = new TestSession();

function envFor(method: string, params: Record<string, unknown> = {}) {
  return {
    REQUEST_METHOD: method,
    PATH_INFO: "/auth/developer",
    "rack.session": session,
    "action_dispatch.request.request_parameters": params,
    "action_dispatch.request.query_parameters": {},
  };
}

describe("TokenVerifier", () => {
  it("passes a GET request", async () => {
    await expect(new TokenVerifier().call(envFor("GET"))).resolves.toBeUndefined();
  });

  it("raises on a POST request without a token", async () => {
    await expect(new TokenVerifier().call(envFor("POST"))).rejects.toThrow(
      ActionController.InvalidAuthenticityToken,
    );
  });

  it("raises on a POST request with a bad token", async () => {
    await expect(
      new TokenVerifier().call(envFor("POST", { authenticity_token: "b".repeat(43) })),
    ).rejects.toThrow(ActionController.InvalidAuthenticityToken);
  });

  it("passes a POST request with a valid token", async () => {
    const verifier = new TokenVerifier() as TokenVerifier & {
      formAuthenticityToken(): Promise<string>;
      commitCsrfToken(request: unknown): Promise<void>;
    };
    verifier.request = new ActionDispatch.Request(envFor("GET"));
    const token = await verifier.formAuthenticityToken();
    await verifier.commitCsrfToken(verifier.request);
    await expect(
      new TokenVerifier().call(envFor("POST", { authenticity_token: token })),
    ).resolves.toBeUndefined();
  });
});
