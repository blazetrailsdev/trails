import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { createArModelsPlugin } from "../../lib/tsc-wrapper/ar-models-plugin.js";
import { collectBaseDescendants } from "../../lib/type-virtualization/transitive-extends-walker.js";

const MODELS: Record<string, [string, string]> = {
  User: ["app/models/user.ts", "User"],
  Comment: ["app/models/comment.ts", "Comment"],
  "Admin::User": ["app/models/admin/user.ts", "User"],
  "Admin::Comment": ["app/models/admin/comment.ts", "Comment"],
  "Admin::Post": ["app/models/admin/post.ts", "Post"],
};

const POST_BODY =
  '    this.hasMany("comments");\n' +
  '    this.belongsTo("user");\n' +
  '    this.belongsTo("author", { className: "::User" });\n';

function writeApp(withTable: boolean): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "constant-table-")));
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["app", ".trails/autoload/*/constants.generated.d.ts"],
    }),
  );
  write(
    "node_modules/@blazetrails/activerecord/package.json",
    JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
  );
  write("node_modules/@blazetrails/activerecord/dist/base.d.ts", "export declare class Base {}\n");
  write(
    "node_modules/@blazetrails/activerecord/dist/index.d.ts",
    'export { Base } from "./base.js";\n',
  );
  for (const [cpath, [file, name]] of Object.entries(MODELS)) {
    const body = cpath === "Admin::Post" ? `  static {\n${POST_BODY}  }\n` : "";
    write(
      file,
      `import { Base } from "@blazetrails/activerecord";\nexport class ${name} extends Base {\n${body}}\n`,
    );
  }
  if (withTable) {
    const rows = Object.entries(MODELS).map(
      ([cpath, [file, name]]) =>
        `    ${JSON.stringify(cpath)}: typeof import(${JSON.stringify(`../../../${file.replace(/\.ts$/, ".js")}`)}).${name};`,
    );
    write(
      ".trails/autoload/main/constants.generated.d.ts",
      `declare module "@blazetrails/ruby-compat/object" {\n  interface ConstantTable {\n    "Admin": object;\n${rows.join("\n")}\n  }\n}\n\nexport {};\n`,
    );
  }
  return dir;
}

function virtualizePost(dir: string): string {
  const { modelRegistry, defaultModels, modelFiles, superKeys, constantTable } =
    collectBaseDescendants(path.join(dir, "tsconfig.json"));
  const plugin = createArModelsPlugin({
    modelKeys: new Set(superKeys.keys()),
    modelRegistry,
    defaultModels,
    modelFiles,
    modelSuperKeys: superKeys,
    constantTable,
  });
  const file = path.join(dir, "app/models/admin/post.ts");
  return plugin.virtualize(file, fs.readFileSync(file, "utf8"))!.ts;
}

describe("association targets through the constant table", () => {
  const seats = TopLevel as Record<string, unknown>;
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
    for (const name of ["Admin", "User", "Comment"]) delete seats[name];
  });

  test("types each target as the class compute_type resolves at run time", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const text = virtualizePost(dir);
    expect(text).toMatch(
      /declare comments: .*AssociationProxy<import\("\.\/comment\.js"\)\.Comment>/,
    );
    expect(text).toMatch(/get user\(\): import\("\.\/user\.js"\)\.User \| null/);
    expect(text).toMatch(/get author\(\): import\("\.\.\/user\.js"\)\.User \| null/);
    expect(text).not.toContain("import type");

    const Admin = {};
    constSet(TopLevel, "Admin", Admin);
    class User extends Base {}
    constSet(TopLevel, "User", User);
    class Comment extends Base {}
    constSet(TopLevel, "Comment", Comment);
    class AdminUser extends Base {}
    constSet(Admin, "User", AdminUser);
    class AdminComment extends Base {}
    constSet(Admin, "Comment", AdminComment);
    class Post extends Base {}
    constSet(Admin, "Post", Post);
    expect(Post.computeType("Comment")).toBe(AdminComment);
    expect(Post.computeType("User")).toBe(AdminUser);
    expect(Post.computeType("::User")).toBe(User);
  });

  test("without a table, the class-name registry answers as before", () => {
    const dir = writeApp(false);
    dirs.push(dir);
    const text = virtualizePost(dir);
    expect(text).toContain('import type { Comment } from "../comment.js";');
    expect(text).toMatch(/declare comments: .*AssociationProxy<Comment>/);
  });
});
