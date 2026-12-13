import type {} from "@blazetrails/vitest-matchers";
import { Magic } from "../lib/magic.js";
import { MimeType } from "../lib/mime-type.js";
import { eachContentTypeFixture } from "./support/test-helper.js";
import { stderr, StringIO } from "@blazetrails/ruby-compat";
import { expect, it, describe, vi } from "vitest";

describe("Marcel::MimeType::MagicTest", () => {
  eachContentTypeFixture("magic", (file, name, contentType) => {
    it(`gets type for ${contentType} by using only magic bytes ${name}`, async () => {
      expect(await MimeType.for(file)).toEqual(contentType);
    });
  });

  it("add and remove type", async () => {
    await Magic.add("application/x-my-thing", { extensions: "mtg", parents: "application/json" });
    await Magic.remove("application/x-my-thing");
  });

  it("#extensions", async () => {
    const json = Magic.byExtension("json")!;

    expect(json.extensions()).toEqual(["json"]);
  });

  it(".child?", async () => {
    expect(await Magic.isChild("text/csv", "text/plain")).toBeTruthy();
    expect(await Magic.isChild("text/plain", "text/csv")).toBeFalsy();
  });

  it("no Ruby 3.4 frozen string warnings with StringIO", async () => {
    const content = "Test content for mime detection";
    const io = new StringIO(content);

    const written: string[] = [];
    const spy = vi.spyOn(stderr, "write").mockImplementation((m: string) => {
      written.push(m);
      return true;
    });

    let warnings: string[];
    try {
      await MimeType.for(io);
      warnings = written
        .join("")
        .split("\n")
        .filter((line) => /marcel.*magic\.ts.*frozen/.test(line));
    } finally {
      spy.mockRestore();
    }

    expect(warnings).toBeEmpty();
  });
});
