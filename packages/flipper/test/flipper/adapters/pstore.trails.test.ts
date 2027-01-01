import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { PStore as PStoreDatabase } from "@blazetrails/ruby-compat/pstore";
import { afterEach, beforeEach, expect, it } from "vitest";
import { PStore } from "../../../lib/adapters/pstore.js";
import { Flipper } from "../../../lib/flipper.js";

let dir: string;
let path: string;

beforeEach(() => {
  dir = Dir.mktmpdir();
  path = File.join(dir, "flipper.pstore");
});

afterEach(() => FileUtils.rmRfAsync(dir));

it("answers concurrent calls, the first ones included", async () => {
  const flipper = Flipper.new(new PStore(path));
  const names = ["a", "b", "c", "d"];
  await Promise.all(names.map((name) => flipper.enable(name)));
  expect(await Promise.all(names.map((name) => flipper.isEnabled(name)))).toEqual(
    names.map(() => true),
  );
});

it("reads what another adapter wrote to the same file", async () => {
  await Flipper.new(new PStore(path)).enableActor("search", new Flipper.Actor("User;é"));
  const actors = await Flipper.new(new PStore(path)).get("search").actorsValue();
  expect([...actors]).toEqual(["User;é"]);
});

it("raises for a missing directory on the first read", async () => {
  const adapter = new PStore(File.join(dir, "missing", "flipper.pstore"));
  await expect(adapter.features()).rejects.toThrow(PStoreDatabase.Error);
});

it("rejects an unsupported data type before it opens the store", async () => {
  const adapter = new PStore(File.join(dir, "missing", "flipper.pstore"));
  const feature = new Flipper.Feature("search", adapter);
  const gate = Object.create(feature.gate("boolean"), { dataType: { value: "nope" } });
  await expect(adapter.disable(feature, gate, new Flipper.Types.Boolean(false))).rejects.toThrow(
    "is not supported by this adapter yet",
  );
});

it("inspects with its class name and store before the first read", () => {
  expect(new PStore(path).inspect()).toMatch(
    /^#<Flipper::Adapters::PStore:\d+ name=nil, path=".*", store=#<PStore:0x[0-9a-f]+>>$/,
  );
});
