import {
  buildManifest,
  checkPendingMigrations,
  generateManifest,
  init,
  renderManifest,
  run,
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
    expectTypeOf(renderManifest(await scanModels("app/models"))).toEqualTypeOf<string>();
    expectTypeOf(await buildManifest("app/models")).toEqualTypeOf<string>();
    expectTypeOf(await run(["db:migrate"], ".")).toEqualTypeOf<number>();
    expectTypeOf((await checkPendingMigrations()).length).toEqualTypeOf<number>();
    // @ts-expect-error the manifest is written under the application root
    await generateManifest("app/models");
  });
});
