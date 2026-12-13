import {
  File,
  Pathname,
  RUBY_ENGINE,
  ObjectSpace,
  Tempfile,
  StringIO,
} from "@blazetrails/ruby-compat";
import { RewindableInput } from "@blazetrails/rack";
import { MimeType } from "../lib/mime-type.js";
import { files } from "./support/test-helper.js";
import { beforeEach, expect, it, describe } from "vitest";

describe("Marcel::MimeTypeTest", () => {
  let path: string;

  beforeEach(() => {
    path = files("image.gif").toString();
  });

  it("gets content type from Files", async () => {
    const contentType = await File.open(path, undefined, (file) => MimeType.for(file));

    expect(contentType).toEqual("image/gif");
  });

  it("gets content type from Pathnames", async () => {
    const contentType = await MimeType.for(new Pathname(path));

    expect(contentType).toEqual("image/gif");
  });

  it.skipIf(RUBY_ENGINE() === "jruby")("closes Pathname files after use", async () => {
    const openFiles: File[] = [];
    ObjectSpace.eachObject(File, (f) => {
      if (!(f as File).isClosed()) openFiles.push(f as File);
    });

    expect(!openFiles.some((f) => f.path() === path)).toBeTruthy();
  });

  it("gets content type from Tempfiles", async () => {
    await Tempfile.open("Marcel", undefined, async (tempfile: Tempfile) => {
      await tempfile.write(await File.read(path));
      const contentType = await MimeType.for(tempfile);
      return expect(contentType).toEqual("image/gif");
    });
  });

  it("gets content type from IOs", async () => {
    const io = new StringIO(await File.read(path));
    const contentType = await MimeType.for(io);

    expect(contentType).toEqual("image/gif");
  });

  it("gets content type from sources that conform to Rack RewindableInput", async () => {
    const io = new StringIO(await File.read(path));
    const wrapper = new RewindableInput(io);
    const contentType = await MimeType.for(wrapper);

    expect(contentType).toEqual("image/gif");
  });

  // PERMANENT-SKIP: Rack::Lint::InputWrapper is rack 2, behind `if Rack::Lint.const_defined?(:InputWrapper)` (vendor/marcel/v1.1.1/test/mime_type_test.rb:48); trails ports rack 3.2.8, where it is Rack::Lint::Wrapper::InputWrapper (vendor/rack/v3.2.8/lib/rack/lint.rb:71, :495)
  it.skip("gets content type from sources that conform to Rack 2's Rack::Lint::InputWrapper", () => {});
});
