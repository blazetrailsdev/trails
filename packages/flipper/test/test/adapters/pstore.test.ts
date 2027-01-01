import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PStore } from "../../../lib/adapters/pstore.js";
import { sharedAdapterTests } from "../../../lib/test/shared-adapter-test.js";

describe("PstoreTest", () => {
  let dir: string;
  let adapter: PStore;

  beforeEach(() => {
    dir = Dir.mktmpdir();
    adapter = new PStore(File.join(dir, "flipper.pstore"));
  });

  afterEach(() => FileUtils.rmRfAsync(dir));

  sharedAdapterTests(() => adapter);

  it("defaults path to flipper pstore", () => {
    expect(new PStore().path).toEqual("flipper.pstore");
  });
});
