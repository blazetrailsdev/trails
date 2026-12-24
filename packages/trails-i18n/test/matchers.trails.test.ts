import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import "./unit/matchers/have-keys-for-restrict-dependent-destroy-matcher.js";
import "./unit/matchers/have-missing-particular-pluralization-keys-matcher.js";

describe("the locale file matchers", () => {
  let directory: string;
  const file = async (body: string) => {
    const filepath = path.join(directory, "ru.yml");
    await writeFile(filepath, body);
    return filepath;
  };

  beforeAll(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "trails-i18n-"));
  });

  afterAll(() => rm(directory, { recursive: true }));

  it("reports a restrict_dependent_destroy message with other keys", async () => {
    const filepath = await file(
      "ru:\n  activerecord:\n    errors:\n      messages:\n        restrict_dependent_destroy:\n          one: a\n          has_many: b\n",
    );
    await expect(expect(filepath).toHaveKeysForRestrictDependentDestroy()).rejects.toThrow(
      "ru.activerecord.errors.messages.restrict_dependent_destroy.has_one",
    );
  });

  it("reports a missing plural key", async () => {
    const filepath = await file("ru:\n  minutes:\n    one: a\n    other: b\n");
    await expect(expect(filepath).not.toHaveMissingParticularPluralizationKeys()).rejects.toThrow(
      "minutes.few",
    );
  });
});
