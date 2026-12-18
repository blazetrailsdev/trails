import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { Hash } from "@blazetrails/ruby-compat/hash";

function hashOf(key: string, value: number): Hash<string, number> {
  const hash = new Hash<string, number>();
  hash.set(key, value);
  return hash;
}
import { rbModToS } from "@blazetrails/ruby-compat/object";
import { OmniAuth } from "../lib/omniauth.js";

describe("OmniAuth", () => {
  it("has a version", () => {
    expect(OmniAuth.VERSION).toBe("2.4.2");
  });

  it("seeds the configuration from its defaults", () => {
    const config = OmniAuth.config();
    expect(config.pathPrefix).toBe("/auth");
    expect(config.allowedRequestMethods).toEqual(["post"]);
    expect(config.onFailure()).toBe(OmniAuth.FailureEndpoint);
    expect(config.requestValidationPhase()).toBe(OmniAuth.AuthenticityTokenProtection);
    expect(config.formCss).toBe(OmniAuth.Form.DEFAULT_CSS);
  });

  it("rejects a max_remembered_sign_ins below 1", () => {
    expect(() => {
      OmniAuth.config().maxRememberedSignIns = 0;
    }).toThrow("max_remembered_sign_ins must be an Integer of at least 1");
  });

  it("redirects to the failure path", () => {
    const [status, headers] = OmniAuth.FailureEndpoint.call({
      "omniauth.error.type": "invalid_credentials",
      "omniauth.origin": "/a b",
    });
    expect(status).toBe(302);
    expect(headers["location"]).toBe("/auth/failure?message=invalid_credentials&origin=%2Fa+b");
  });

  it("misses a camelization for an Object.prototype name", () => {
    expect(OmniAuth.Utils.camelize("constructor")).toBe("Constructor");
  });

  it("deep merges a ruby-compat Hash", () => {
    const merged = OmniAuth.Utils.deepMerge({ a: hashOf("b", 1) }, { a: hashOf("c", 2) });
    expect([...merged.a.entries()]).toEqual([
      ["b", 1],
      ["c", 2],
    ]);
  });

  it("yields the form to a fieldset block", () => {
    const form = new OmniAuth.Form();
    let yielded: unknown = null;
    form.fieldset("L", {}, (f) => {
      yielded = f;
    });
    expect(yielded).toBe(form);
  });

  it("builds a form", () => {
    const html = OmniAuth.Form.build(
      { title: "T" },
      function (this: InstanceType<typeof OmniAuth.Form>) {
        this.textField("Name", "name");
      },
    ).toHtml();
    expect(html).toContain("<title>T</title>");
    expect(html).toContain("<input type='text' id='name' name='name'/>");
    expect(html).toContain("<button type='submit'>Connect</button>");
  });

  it("names the nested InfoHash class", () => {
    expect(rbModToS(OmniAuth.AuthHash.InfoHash)).toBe("OmniAuth::AuthHash::InfoHash");
  });
});
