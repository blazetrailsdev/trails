import { fsAdapterConfig, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { afterEach, describe, expect, it } from "vitest";
import { packageDirname } from "../lib/mounted-files.js";

describe("packageDirname", () => {
  const { adapter } = fsAdapterConfig;

  afterEach(() => {
    fsAdapterConfig.adapter = adapter;
  });

  it("answers the build-time relative path of a package above a one-segment mount", () => {
    const dist = packageDirname("/bundle", "../../../actiontext", "../../../actiontext/dist", true);
    packageDirname("/srv/apps/blog", "../..", "../../dist");

    expect(dist).toBe("/actiontext/dist");
    expect(getPath().relative!("/bundle", "/actiontext/dist/app/models")).toBe(
      "../../../actiontext/dist/app/models",
    );
    expect(getPath().relative!("/bundle", "/bundle/app/models")).toBe("app/models");
    expect(getPath().relative!("/srv/apps/blog", "/srv/apps/blog/app/models")).toBe("app/models");
  });
});
