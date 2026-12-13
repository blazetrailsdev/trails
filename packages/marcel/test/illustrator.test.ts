import { MimeType } from "../lib/mime-type.js";
import { files } from "./support/test-helper.js";
import { expect, it, describe } from "vitest";

describe("Marcel::MimeType::IllustratorTest", () => {
  it(".ai uploaded as application/postscript", async () => {
    const file = files("name/application/illustrator/illustrator.ai");

    expect(
      await MimeType.for(file, { name: "illustrator.ai", declaredType: "application/postscript" }),
    ).toEqual("application/illustrator");
  });

  it(".ai uploaded as application/pdf", async () => {
    const file = files("name/application/illustrator/illustrator.ai");

    expect(
      await MimeType.for(file, { name: "illustrator.ai", declaredType: "application/pdf" }),
    ).toEqual("application/illustrator");
  });

  it(".ai uploaded as binary", async () => {
    const file = files("name/application/illustrator/illustrator.ai");

    expect(
      await MimeType.for(file, {
        name: "illustrator.ai",
        declaredType: "application/octet-stream",
      }),
    ).toEqual("application/illustrator");
  });
});
