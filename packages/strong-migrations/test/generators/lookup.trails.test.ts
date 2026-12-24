import { expect, it } from "vitest";
import "@blazetrails/strong-migrations";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";

it("an application finds the install generator by its name", async () => {
  const generator = await Trails.Generators!.findByNamespace("strong-migrations:install");
  expect(generator?.name).toBe("StrongMigrations::Generators::InstallGenerator");
});
