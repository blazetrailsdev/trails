import { Encoding, getFs, getOsAsync, getPath } from "@blazetrails/ruby-compat";
import { kernelCatch, kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { afterEach, describe, expect, it } from "vitest";
import { Base } from "../../lib/base.js";
import { Body } from "../../lib/renderer/streaming-template-renderer.js";
import { Template } from "../../lib/template.js";
import { TSE } from "../../lib/template/handlers/tse.js";
import { File as SourcesFile } from "../../lib/template/sources/file.js";

const dirs: string[] = [];

async function binarySource(bytes: string): Promise<SourcesFile> {
  const fs = getFs();
  const path = getPath();
  const dir = await fs.mkdtemp!(`${(await getOsAsync()).tmpdir()}${path.sep}tse-template-`);
  dirs.push(dir);
  const filename = path.join(dir, "template.html.tse");
  await fs.writeFile!(
    filename,
    Uint8Array.from(bytes, (c) => c.charCodeAt(0)),
  );
  return new SourcesFile(filename);
}

function withExternalEncoding<T>(encoding: string | Encoding, block: () => T): T {
  const old = Encoding.defaultExternal;
  Encoding.defaultExternal = encoding;
  try {
    return block();
  } finally {
    Encoding.defaultExternal = old;
  }
}

describe("Template#variable", () => {
  it("names a kebab-case partial's variable in snake_case", () => {
    const template = new Template("", "users/_push-subscription.html.tse", new TSE(), {
      locals: [],
      virtualPath: "users/_push-subscription",
    });
    expect(template.variable).toBe("push_subscription");
  });
});

describe("Template#encode!", () => {
  afterEach(async () => {
    for (const dir of dirs.splice(0)) getFs().rmSync(dir, { recursive: true, force: true });
  });

  const newTemplate = (body: string | SourcesFile): Template =>
    new Template(body, "hello template", new TSE(), {
      virtualPath: null,
      format: "html",
      locals: [],
    });

  const render = async (template: Template): Promise<string> =>
    String(
      await template.render(new (Base.withEmptyTemplateCache())(null, {}, null), {}, null, {}),
    );

  it("passes a String source to the handler untouched", async () => {
    expect(await render(newTemplate("hello \u{fc}mlat"))).toBe("hello \u{fc}mlat");
  });

  it("decodes a file source in Encoding.default_external", async () => {
    const source = await binarySource("hello \xFCmlat");
    const rendered = withExternalEncoding("ISO-8859-1", () => render(newTemplate(source)));
    expect(await rendered).toBe("hello \u{fc}mlat");
  });

  it("decodes a file source in its magic-comment encoding, leaving a blank line", async () => {
    const template = newTemplate(await binarySource("# encoding: ISO-8859-1\nhello \xFCmlat"));
    expect(await render(template)).toBe("\nhello \u{fc}mlat");
  });

  it("raises WrongEncodingError for bytes invalid in the magic-comment encoding", async () => {
    const template = newTemplate(await binarySource("# encoding: UTF-8\nhello \xFCmlat"));
    await expect(render(template)).rejects.toThrow(/Your template was not saved as valid UTF-8/);
  });
});

describe("a throw while rendering", () => {
  it("passes through Template#render to its catch", async () => {
    const template = new Template("<% halt() %>", "halting template", new TSE(), {
      virtualPath: null,
      format: "html",
      locals: ["halt"],
    });
    const view = new (Base.withEmptyTemplateCache())(null, {}, null);
    const halt = () => kernelThrow("halt", "thrown");
    expect(await kernelCatch("halt", () => template.render(view, { halt }))).toBe("thrown");
  });

  it("passes through StreamingTemplateRenderer::Body#each to its catch", async () => {
    const chunks: string[] = [];
    const body = new Body(async () => kernelThrow("halt", "thrown"));
    expect(await kernelCatch("halt", () => body.each((chunk) => chunks.push(chunk)))).toBe(
      "thrown",
    );
    expect(chunks).toEqual([]);
  });
});
