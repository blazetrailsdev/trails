import { CLASS_METHODS } from "@blazetrails/devise/model-macros.js";
import { describe, expect, it } from "vitest";
import { devise } from "../lib/model-macros.js";

describe("the devise class macro's registration", () => {
  const members = (module: string): string[] => devise([module]).members.map(({ name }) => name);

  it("adds DatabaseAuthenticatable's class methods with twoFactorAuthenticatable, which includes it", () => {
    expect(members("twoFactorAuthenticatable")).toEqual(
      expect.arrayContaining([...CLASS_METHODS.databaseAuthenticatable]),
    );
    expect(members("twoFactorBackupable")).not.toContain("findForDatabaseAuthentication");
  });
});
