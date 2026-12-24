import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { camelize } from "@blazetrails/activesupport";
import { StrongMigrations } from "@blazetrails/strong-migrations";
import { rubyMessageToTrails } from "./support/ruby-message-to-trails.js";

const ruby = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "fixtures/error-messages.json"), "utf8"),
) as Record<string, string>;

describe("StrongMigrations.errorMessages", () => {
  it("has the gem's keys in the gem's order", () => {
    expect(Object.keys(StrongMigrations.errorMessages)).toEqual(
      Object.keys(ruby).map((key) => camelize(key, false)),
    );
  });

  it.for(Object.keys(ruby))("%s has the gem's words and trails code", (key) => {
    expect(StrongMigrations.errorMessages[camelize(key, false)]).toBe(
      rubyMessageToTrails(key, ruby[key]),
    );
  });

  it("leaves only removeIndex disabled", () => {
    const disabled = Object.keys(StrongMigrations.errorMessages).filter(
      (key) => !StrongMigrations.isCheckEnabled(key),
    );
    expect(disabled).toEqual(["removeIndex"]);
  });
});
