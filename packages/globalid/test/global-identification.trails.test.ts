import "./helper.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MessageVerifier } from "@blazetrails/activesupport/message-verifier";
import { resetConstants, TopLevel, constSet } from "@blazetrails/ruby-compat";
import { GlobalID } from "../lib/global-id.js";
import { SignedGlobalID } from "../lib/signed-global-id.js";
import { toGidParam, toSgidParam } from "../lib/identification.js";
import { Locator } from "../lib/locator.js";

function makeVerifier(): MessageVerifier {
  return new MessageVerifier("test-secret", { digest: "sha256", urlSafe: true });
}

class Person {
  static name = "Person";
  static primaryKey = "id";
  id: string;
  constructor(id: string) {
    this.id = id;
  }
  static async find(id: unknown): Promise<Person | Person[]> {
    if (Array.isArray(id)) return id.map((i) => new Person(String(i)));
    return new Person(String(id));
  }
}

describe("GlobalIdentificationTest", () => {
  beforeEach(() => {
    GlobalID.setApp("bcx");
    constSet(TopLevel, "Person", Person);
  });
  afterEach(() => {
    GlobalID["_app"] = undefined;
    resetConstants();
  });

  it("toGidParam round-trips through GlobalID.parse", () => {
    const p = new Person("5");
    const parsed = GlobalID.parse(toGidParam.call(p));
    expect(parsed!.modelId).toBe("5");
  });

  it("toSgidParam returns a verifiable token", () => {
    const verifier = makeVerifier();
    const token = toSgidParam.call(new Person("2"), { verifier });
    expect(typeof token).toBe("string");
    const parsed = SignedGlobalID.parse(token, { verifier });
    expect(parsed).not.toBeNull();
    expect(parsed!.uri.toString()).toBe("gid://bcx/Person/2");
  });
});

describe("Locator.locateSigned + locateManySigned", () => {
  let previousVerifier: MessageVerifier | undefined;
  beforeEach(() => {
    GlobalID.setApp("bcx");
    constSet(TopLevel, "Person", Person);
    previousVerifier = SignedGlobalID.verifier;
  });
  afterEach(() => {
    GlobalID["_app"] = undefined;
    SignedGlobalID.verifier = previousVerifier;
    resetConstants();
  });

  it("locate_signed finds a record by valid SGID", async () => {
    const verifier = makeVerifier();
    const sgid = SignedGlobalID.create(new Person("7"), { verifier });
    const found = (await Locator.locateSigned(sgid.toString(), { verifier })) as Person;
    expect(found).toBeInstanceOf(Person);
    expect(found.id).toBe("7");
  });

  it("locate_signed finds a record by purpose-scoped SGID when for: matches", async () => {
    const verifier = makeVerifier();
    const sgid = SignedGlobalID.create(new Person("9"), { verifier, for: "login" });
    const found = (await Locator.locateSigned(sgid.toString(), {
      verifier,
      for: "login",
    })) as Person;
    expect(found).toBeInstanceOf(Person);
    expect(found.id).toBe("9");
  });

  it("locate_signed returns null for invalid signature or purpose mismatch", async () => {
    const v1 = makeVerifier();
    const v2 = new MessageVerifier("other", { digest: "sha256", urlSafe: true });
    const sgid = SignedGlobalID.create(new Person("7"), { verifier: v1, for: "login" });
    expect(await Locator.locateSigned(sgid.toString(), { verifier: v2 })).toBeNull();
    expect(await Locator.locateSigned(sgid.toString(), { verifier: v1, for: "signup" })).toBeNull();
  });

  it("locate_many_signed filters by for: purpose", async () => {
    const verifier = makeVerifier();
    SignedGlobalID.verifier = verifier;
    const matching = SignedGlobalID.create(new Person("1"), { verifier, for: "login" });
    const mismatched = SignedGlobalID.create(new Person("2"), { verifier, for: "signup" });
    const found = await Locator.locateManySigned([matching.toString(), mismatched.toString()], {
      verifier,
      for: "login",
    });
    expect(found).toHaveLength(1);
    expect((found[0] as Person).id).toBe("1");
  });

  it("accepts SignedGlobalID instances directly (no toString needed)", async () => {
    const verifier = makeVerifier();
    SignedGlobalID.verifier = verifier;
    const sgid = SignedGlobalID.create(new Person("4"), { verifier });
    const sgid2 = SignedGlobalID.create(new Person("5"), { verifier });
    const found = (await Locator.locateSigned(sgid, { verifier })) as Person;
    expect(found.id).toBe("4");
    const many = await Locator.locateManySigned([sgid, sgid2], { verifier });
    expect(many).toHaveLength(2);
    expect((many[0] as Person).id).toBe("4");
    expect((many[1] as Person).id).toBe("5");
  });

  it("locate_many_signed locates the valid subset", async () => {
    const verifier = makeVerifier();
    SignedGlobalID.verifier = verifier;
    const wrongVerifier = new MessageVerifier("other", { digest: "sha256", urlSafe: true });
    const validSgid = SignedGlobalID.create(new Person("1"), { verifier });
    const invalidSgid = SignedGlobalID.create(new Person("2"), { verifier: wrongVerifier });
    const validSgid2 = SignedGlobalID.create(new Person("3"), { verifier });

    const found = await Locator.locateManySigned(
      [validSgid.toString(), invalidSgid.toString(), validSgid2.toString()],
      { verifier },
    );
    expect(found).toHaveLength(2);
    expect((found[0] as Person).id).toBe("1");
    expect((found[1] as Person).id).toBe("3");
  });
});
