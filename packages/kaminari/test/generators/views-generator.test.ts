import { afterEach, describe, expect, it } from "vitest";
import { isPresent } from "@blazetrails/activesupport";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { OpenURI } from "@blazetrails/ruby-compat/open-uri";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { getEnv } from "@blazetrails/activesupport";
import { GitHubApiHelper, ViewsGenerator } from "../../lib/generators/kaminari/views-generator.js";

async function runGenerator(
  args: string[],
  block: (out: string, files: string[]) => void,
): Promise<void> {
  const dir = Dir.mktmpdir();
  try {
    const out = await capture(":stdout", () =>
      ViewsGenerator.start(args, { destinationRoot: dir }),
    );
    const files = Dir.glob(File.join(dir, "app/views/kaminari/*"));
    block(out, files.map((f) => File.basename(f)).sort());
  } finally {
    FileUtils.rmRf(dir);
  }
}

describe("ViewsGeneratorDefaultThemeTest", () => {
  it("copies the tse templates", async () => {
    await runGenerator(["default"], (out, files) => {
      expect(files).toEqual([
        "_first-page.html.tse",
        "_gap.html.tse",
        "_last-page.html.tse",
        "_next-page.html.tse",
        "_page.html.tse",
        "_paginator.html.tse",
        "_prev-page.html.tse",
      ]);
      expect(out).not.toMatch(/not supported/);
    });
  });

  it("falls back to tse with a warning for an unsupported template engine", async () => {
    await runGenerator(["default", "-e", "tailwindcss"], (out, files) => {
      expect(files.filter((f) => f.endsWith(".html.tse")).length).toBe(7);
      expect(out).toMatch(/template_engine: tailwindcss is not supported\. Falling back to tse\./);
    });
  });
});

describe("ViewsGeneratorNetworkErrorTest", () => {
  const RATE_LIMIT_EXCEEDED = new OpenURI.HTTPError("403 rate limit exceeded", new StringIO());
  const original = { ...GitHubApiHelper };

  const stubGithubApi = (stubs: Partial<typeof GitHubApiHelper>) => {
    Object.assign(GitHubApiHelper, stubs);
    ViewsGenerator._themes = null;
  };

  afterEach(() => stubGithubApi(original));

  it("the banner does not raise when the themes are not available", async () => {
    stubGithubApi({ getFilesInMaster: () => Promise.reject(RATE_LIMIT_EXCEEDED) });
    expect(await ViewsGenerator.banner()).toMatch(/- default/);
  });

  it("the banner does not raise when the theme descriptions are not available", async () => {
    stubGithubApi({
      getFilesInMaster: async () => [
        ["bootstrap4/DESCRIPTION", "sha1"],
        ["bootstrap4/app/views/kaminari/_page.html.tse", "sha2"],
      ],
      getContentFor: () => Promise.reject(RATE_LIMIT_EXCEEDED),
    });
    expect(await ViewsGenerator.banner()).toMatch(/- bootstrap4/);
  });

  it("tells that the themes are not available", async () => {
    stubGithubApi({ getFilesInMaster: () => Promise.reject(RATE_LIMIT_EXCEEDED) });
    await runGenerator(["bootstrap4"], (out, files) => {
      expect(out).toMatch(/could not fetch the themes from GitHub/);
      expect(files).toHaveLength(0);
    });
  });

  it("tells that the templates could not be downloaded", async () => {
    stubGithubApi({
      getFilesInMaster: async () => [["bootstrap4/app/views/kaminari/_page.html.tse", "sha"]],
      getContentFor: () => Promise.reject(RATE_LIMIT_EXCEEDED),
    });
    await runGenerator(["bootstrap4"], (out, files) => {
      expect(out).toMatch(
        /could not download the templates from GitHub \(403 rate limit exceeded\)/,
      );
      expect(files).toHaveLength(0);
    });
  });
});

describe.skipIf(!isPresent(getEnv("GENERATOR_SPEC")))("ViewsGeneratorTest", () => {
  it(".themes is a public class method", () => {
    expect(rbObjRespondTo(ViewsGenerator, "themes")).toBeTruthy();
  });

  it(".banner does not raise", async () => {
    await expect(Promise.resolve(ViewsGenerator.banner())).resolves.not.toThrow();
  });
});

describe.skipIf(!isPresent(getEnv("GENERATOR_SPEC")))("GitHubApiHelperTest", () => {
  it(".get_files_in_master", async () => {
    expect(await GitHubApiHelper.getFilesInMaster()).toContainEqual([
      "README.md",
      "7f712676aac6bcd912981a9189c110303a1ee266",
    ]);
  });

  it(".get_content_for", async () => {
    expect((await GitHubApiHelper.getContentFor("README.md")).startsWith("# ")).toBeTruthy();
  });
});
