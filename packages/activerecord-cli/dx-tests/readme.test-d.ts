import {
  checkPendingMigrations,
  generateManifest,
  init,
  scanModels,
  type InitResult,
  type ManifestResult,
  type ModelEntry,
} from "@blazetrails/activerecord-cli";
import { describe, expectTypeOf, it } from "vitest";

describe("the library entry points", () => {
  it("answer what the commands print", async () => {
    expectTypeOf(await init("shop")).toEqualTypeOf<InitResult>();
    expectTypeOf(await scanModels("app/models")).toEqualTypeOf<ModelEntry[]>();
    expectTypeOf(await generateManifest("app/models", ".")).toEqualTypeOf<ManifestResult>();
    expectTypeOf((await checkPendingMigrations()).length).toEqualTypeOf<number>();
    // @ts-expect-error the manifest is written under the application root
    await generateManifest("app/models");
  });
});
