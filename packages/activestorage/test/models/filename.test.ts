import { describe, expect, it } from "vitest";
import { ActiveSupportJSON } from "@blazetrails/activesupport";
import { assertOperator } from "@blazetrails/activesupport/testing/assertions";
import { rbEqq, rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { Filename } from "../../lib/app/models/active-storage/filename.js";

describe("ActiveStorage::FilenameTest", () => {
  it("base", () => {
    expect(new Filename("racecar.jpg").base()).toBe("racecar");
    expect(new Filename("race.car.jpg").base()).toBe("race.car");
    expect(new Filename("racecar").base()).toBe("racecar");
  });

  it("extension with delimiter", () => {
    expect(new Filename("racecar.jpg").extensionWithDelimiter()).toBe(".jpg");
    expect(new Filename("race.car.jpg").extensionWithDelimiter()).toBe(".jpg");
    expect(new Filename("racecar").extensionWithDelimiter()).toBe("");
  });

  it("extension without delimiter", () => {
    expect(new Filename("racecar.jpg").extensionWithoutDelimiter()).toBe("jpg");
    expect(new Filename("race.car.jpg").extensionWithoutDelimiter()).toBe("jpg");
    expect(new Filename("racecar").extensionWithoutDelimiter()).toBe("");
  });

  it("base and extension use the sanitized filename", () => {
    const filename = new Filename("race\0car.j\0pg");

    expect(filename.base()).toBe("race-car");
    expect(filename.extensionWithDelimiter()).toBe(".j-pg");
    expect(filename.extension()).toBe("j-pg");
  });

  it("base and extension transcode invalid UTF-8", () => {
    const filename = new Filename("caf\uDCFF.photo\uDCFF");

    expect(filename.base()).toBe("caf\uFFFD");
    expect(filename.extensionWithDelimiter()).toBe(".photo\uFFFD");
    expect(filename.extension()).toBe("photo\uFFFD");
  });

  it("base and extension preserve Unicode", () => {
    const filename = new Filename("café.写真");

    expect(filename.base()).toBe("café");
    expect(filename.extensionWithDelimiter()).toBe(".写真");
    expect(filename.extension()).toBe("写真");
  });

  it("sanitize", () => {
    for (const character of '%$|:;/<>?*"\t\r\n\\\u0000') {
      const filename = new Filename(`foo${character}bar.pdf`);
      expect(filename.sanitized()).toBe("foo-bar.pdf");
      expect(filename.toString()).toBe("foo-bar.pdf");
    }
  });

  it("sanitize transcodes to valid UTF-8", () => {
    for (const [actual, expected] of Object.entries({
      "\uDCAD": "\uFFFD",
      "\uDCCF": "\uFFFD",
      "\x00": "",
    })) {
      expect(new Filename(actual).sanitized()).toBe(expected);
    }
  });

  it("strips RTL override chars used to spoof unsafe executables as docs", () => {
    expect(new Filename("evil\u202Efdp.exe").sanitized()).toBe("evil-fdp.exe");
  });

  it("compare case-insensitively", () => {
    assertOperator(new Filename("foobar.pdf"), "==", new Filename("FooBar.PDF"));
  });

  it("compare sanitized", () => {
    assertOperator(new Filename("foo-bar.pdf"), "==", new Filename("foo\tbar.pdf"));
  });

  it("String equality", () => {
    expect(rbEqq("foo-bar.pdf", new Filename("foo-bar.pdf"))).toBe(true);
    expect(rbEqual("foo-bar.pdf", new Filename("foo-bar.pdf"))).toBe(true);
  });

  it("encoding to json", () => {
    expect(ActiveSupportJSON.encode(new Filename("foo.pdf"))).toBe('"foo.pdf"');
    expect(ActiveSupportJSON.encode({ filename: new Filename("foo.pdf") })).toBe(
      '{"filename":"foo.pdf"}',
    );
    expect(JSON.stringify({ filename: new Filename("foo.pdf") })).toBe('{"filename":"foo.pdf"}');
  });
});
