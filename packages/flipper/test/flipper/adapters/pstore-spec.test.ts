import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PStore } from "../../../lib/adapters/pstore.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

describe("Flipper::Adapters::PStore", () => {
  let dir: string;
  let subject: PStore;

  beforeEach(() => {
    dir = Dir.mktmpdir();
    subject = new PStore(File.join(dir, "flipper.pstore"));
  });

  afterEach(() => FileUtils.rmRfAsync(dir));

  aFlipperAdapter(() => subject);
  anAdapterThatStoresItsSyncVersion(() => subject);

  it("defaults path to flipper.pstore", () => {
    expect(new PStore().path).toEqual("flipper.pstore");
  });
});
