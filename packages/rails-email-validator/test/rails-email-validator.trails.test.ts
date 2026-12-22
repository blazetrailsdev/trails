import { describe, expect, it } from "vitest";
import { EmailValidator } from "../lib/trails-email-validator.js";

describe("EmailValidator#convertIdn", () => {
  const validator = new EmailValidator({ attributes: ["email"] });

  it.each([
    "example.com/evil",
    "example.com?x",
    "example.com#x",
    "example.com\\x",
    "ex%61mple.com",
    "exa\tmple.com",
    "1.2",
  ])("leaves %j as typed", (domain) => {
    expect(validator.convertIdn(domain)).toBe(domain);
  });

  it("encodes an internationalized domain", () => {
    expect(validator.convertIdn("müller.de")).toBe("xn--mller-kva.de");
  });

  it("returns the domain when it cannot be encoded", () => {
    expect(validator.convertIdn("\u00AD.de")).toBe("\u00AD.de");
  });
});

describe("EmailValidator#validateEach", () => {
  const validator = new EmailValidator({ attributes: ["email"], validateMx: false });

  it.each([
    "a@example.com/evil",
    "a@example.com?x",
    "a@example.com#x",
    "a@example.com\\x",
    "a@ex%61mple.com",
  ])("rejects %j", async (email) => {
    const added: string[] = [];
    const record = { errors: { add: (_attribute: string, type: string) => added.push(type) } };
    await validator.validateEach(record as never, "email", email);
    expect(added).toEqual([":invalid"]);
  });
});
