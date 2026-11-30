import ts from "typescript-5";
import { describe, expect, it } from "vitest";
import { openapiClient } from "../../lib/plugins/openapi-client.js";
import { generate } from "./openapi-fixture.js";

function diagnostics(controller: string): string[] {
  const files: Record<string, string> = {
    "/app/javascript/api.generated.ts": openapiClient(generate().document),
    "/app/javascript/controllers/post-controller.ts": controller,
  };
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const getSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, ...rest) =>
    name in files
      ? ts.createSourceFile(name, files[name], version, true)
      : getSourceFile(name, version, ...rest);
  host.fileExists = (
    (exists) => (name: string) =>
      name in files || exists(name)
  )(host.fileExists.bind(host));
  host.readFile = (
    (read) => (name: string) =>
      files[name] ?? read(name)
  )(host.readFile.bind(host));
  host.directoryExists = (
    (exists) => (name: string) =>
      name.startsWith("/app") || exists(name)
  )(host.directoryExists!.bind(host));
  const program = ts.createProgram({ rootNames: Object.keys(files), options, host });
  return ts
    .getPreEmitDiagnostics(program)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

describe("openapi client", { timeout: 60_000 }, () => {
  it("types each operation from the document", () => {
    expect(
      diagnostics(`
        import { api, type Post } from "../api.generated";
        export async function save(): Promise<Post | string[]> {
          const posts: Post[] = (await api.posts.index()).body;
          await api.admin.posts.index();
          const result = await api.posts.create({ post: { title: "t", body: "b", tags: [] } });
          if (result.status === 422) return result.body.errors;
          return result.body ?? posts[0];
        }
        export const show = () => api.posts.show({ id: 1 });
      `),
    ).toEqual([]);
  });

  it("rejects a wrong body key or a missing path param", () => {
    const errors = diagnostics(`
      import { api } from "../api.generated";
      export const a = () => api.posts.create({ post: { titel: "t", body: "b", tags: [] } });
      export const b = () => api.posts.show({ slug: 1 });
    `);
    expect(errors).toHaveLength(2);
  });

  it("sends the CSRF token on non-GET requests and resolves documented statuses", () => {
    const source = openapiClient(generate().document);
    expect(source).toContain('headers["X-CSRF-Token"] = token');
    expect(source).toContain('meta[name="csrf-token"]');
    expect(source).toMatch(/request\("POST", `\/posts`, \[201, 422\], body\)/);
    expect(source).not.toMatch(/^import /m);
  });
});
