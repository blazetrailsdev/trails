import { beforeEach, describe, expect, it } from "vitest";
import { OpenSSL } from "../../lib/openssl.js";
import { TypeError } from "../../lib/type-error.js";

describe("OpenSSL::TestConfig", () => {
  let it_: InstanceType<typeof OpenSSL.Config>;

  beforeEach(() => {
    it_ = OpenSSL.Config.parse(`HOME = .
[ ca ]
default_ca = CA_default
[ CA_default ]
dir = ./demoCA
certs                =                  ./certs
`);
  });

  it("get value", () => {
    expect(it_.getValue("ca", "default_ca")).toBe("CA_default");
    expect(it_.getValue("ca", "no such key")).toBeNull();
    expect(it_.getValue("no such section", "no such key")).toBeNull();
    expect(it_.getValue("", "HOME")).toBe(".");
    expect(() => it_.getValue(null as unknown as string, "HOME")).toThrow(TypeError);
    expect(it_.getValue("unknown", "HOME")).toBe(".");
  });

  it("aref", () => {
    expect(it_.get("default")).toEqual({ HOME: "." });
    expect(it_.get("CA_default")).toEqual({ dir: "./demoCA", certs: "./certs" });
    expect(it_.get("no_such_section")).toEqual({});
    expect(it_.get("")).toEqual({});
  });
});
