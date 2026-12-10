import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import ts5 from "typescript-5";
import { appModelsPlugin, init } from "../../lib/ts-plugin.js";
import { createArModelsPlugin } from "../../lib/tsc-wrapper/ar-models-plugin.js";
import { collectBaseDescendants } from "../../lib/type-virtualization/transitive-extends-walker.js";

const MODELS: Record<string, [string, string]> = {
  User: ["app/models/user.ts", "User"],
  Comment: ["app/models/comment.ts", "Comment"],
  "Admin::User": ["app/models/admin/user.ts", "User"],
  "Admin::Comment": ["app/models/admin/comment.ts", "Comment"],
  "Admin::Post": ["app/models/admin/post.ts", "Post"],
  Settings: ["app/models/settings.ts", "Settings"],
  "Admin::Note": ["app/models/admin/note.ts", "Note"],
};

const BODIES: Record<string, string> = {
  "Admin::Post":
    '    this.hasMany("comments");\n' +
    '    this.belongsTo("user");\n' +
    '    this.belongsTo("author", { className: "::User" });\n' +
    '    this.hasOne("settings");\n' +
    '    this.hasMany("notes");\n',
  "Admin::User": '    this.belongsTo("user");\n',
};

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
    const body = BODIES[cpath] ? `  static {\n${BODIES[cpath]}  }\n` : "";
    const parent = cpath === "Admin::Note" ? "" : " extends Base";
    write(
      file,
      `import { Base } from "@blazetrails/activerecord";\nexport class ${name}${parent} {\n${body}}\n`,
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

function virtualize(dir: string, relative = "app/models/admin/post.ts"): string {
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
  const file = path.join(dir, relative);
  return plugin.virtualize(file, fs.readFileSync(file, "utf8"))!.ts;
}

describe("association targets through the constant table", () => {
  const seats = TopLevel as Record<string, unknown>;
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
    for (const name of ["Admin", "User", "Comment", "Settings"]) delete seats[name];
  });

  test("types each target as the class compute_type resolves at run time", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const text = virtualize(dir);
    expect(text).toMatch(
      /declare comments: .*AssociationProxy<import\("\.\/comment\.js"\)\.Comment>/,
    );
    expect(text).toMatch(/get user\(\): import\("\.\/user\.js"\)\.User \| null/);
    expect(text).toMatch(/get author\(\): import\("\.\.\/user\.js"\)\.User \| null/);
    expect(text).toMatch(/get settings\(\): import\("\.\.\/settings\.js"\)\.Settings \| null/);
    expect(text).not.toMatch(/notes: .*note\.js/);
    expect(virtualize(dir, "app/models/admin/user.ts")).toMatch(
      /get user\(\): import\("\.\.\/user\.js"\)\.User \| null/,
    );

    const Admin = {};
    constSet(TopLevel, "Admin", Admin);
    class User extends Base {}
    constSet(TopLevel, "User", User);
    class Comment extends Base {}
    constSet(TopLevel, "Comment", Comment);
    class AdminUser extends Base {
      static {
        this.belongsTo("user");
      }
    }
    constSet(Admin, "User", AdminUser);
    class AdminComment extends Base {}
    constSet(Admin, "Comment", AdminComment);
    class Post extends Base {
      static {
        this.hasOne("settings");
      }
    }
    constSet(Admin, "Post", Post);
    expect(Post.computeType("Comment")).toBe(AdminComment);
    expect(Post.computeType("User")).toBe(AdminUser);
    expect(Post.computeType("::User")).toBe(User);
    class Settings extends Base {}
    constSet(TopLevel, "Settings", Settings);
    expect(Post.reflectOnAssociation("settings")?.className).toBe("Settings");
    expect(AdminUser.reflectOnAssociation("user")?.klass).toBe(User);
  });

  test("the editor plugin types each target as the tsc path does", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const files = new Map<string, string>();
    const read = (relative: string) => {
      const file = path.join(dir, relative);
      files.set(file, fs.readFileSync(file, "utf8"));
    };
    for (const [file] of Object.values(MODELS)) read(file);
    read(".trails/autoload/main/constants.generated.d.ts");
    const file = path.join(dir, "app/models/admin/post.ts");
    const editor = appModelsPlugin(ts5, files).virtualize(file, files.get(file)!)!.ts;
    const comments = /declare comments: .*AssociationProxy<import\("\.\/comment\.js"\)\.Comment>/;
    expect(editor).toMatch(comments);
    expect(virtualize(dir)).toMatch(comments);
    expect(editor).toMatch(/get author\(\): import\("\.\.\/user\.js"\)\.User \| null/);
  });

  test("the editor retypes a model when the table is rewritten", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const tablePath = path.join(dir, ".trails/autoload/main/constants.generated.d.ts");
    const full = fs.readFileSync(tablePath, "utf8");
    let table = full.replace(/ {4}"Admin::Comment": [^\n]*\n/, "");
    let version = 0;
    const roots = [...Object.values(MODELS).map(([file]) => path.join(dir, file)), tablePath];
    const read = (f: string) => (f === tablePath ? table : ts5.sys.readFile(f));
    const host: ts5.LanguageServiceHost = {
      getProjectVersion: () => String(version),
      getScriptFileNames: () => roots,
      getScriptVersion: (f) => (f === tablePath ? String(version) : "1"),
      getScriptSnapshot: (f) => {
        const text = read(f);
        return text === undefined ? undefined : ts5.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => dir,
      getCompilationSettings: () => ({ module: ts5.ModuleKind.NodeNext, noEmit: true }),
      getDefaultLibFileName: (o) => ts5.getDefaultLibFilePath(o),
      fileExists: ts5.sys.fileExists,
      readFile: read,
    };
    const ls = init({ typescript: ts5 }).create({
      languageService: ts5.createLanguageService(host),
      languageServiceHost: host,
      project: { getCurrentDirectory: () => dir },
      config: {},
    });
    const post = path.join(dir, "app/models/admin/post.ts");
    const text = () => ls.getProgram()!.getSourceFile(post)!.text;
    expect(text()).toMatch(/AssociationProxy<import\("\.\.\/comment\.js"\)\.Comment>/);
    table = full;
    version++;
    expect(text()).toMatch(/AssociationProxy<import\("\.\/comment\.js"\)\.Comment>/);
  });

  test("without a table, the class-name registry answers as before", () => {
    const dir = writeApp(false);
    dirs.push(dir);
    const text = virtualize(dir);
    expect(text).toContain('import type { Comment } from "../comment.js";');
    expect(text).toMatch(/declare comments: .*AssociationProxy<Comment>/);
  });

  test("keeps a subclass's narrowed target when the table resolves both", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const write = (file: string, text: string) => fs.writeFileSync(path.join(dir, file), text);
    write(
      "app/models/owner.ts",
      'import { Base } from "@blazetrails/activerecord";\n' +
        "export class Animal extends Base {}\nexport class Dog extends Animal {}\n" +
        'export class Owner extends Base {\n  static {\n    this.belongsTo("pet", { className: "Animal" });\n  }\n}\n' +
        'export class DogOwner extends Owner {\n  static {\n    this.belongsTo("pet", { className: "Dog" });\n  }\n}\n',
    );
    const table = path.join(dir, ".trails/autoload/main/constants.generated.d.ts");
    write(
      ".trails/autoload/main/constants.generated.d.ts",
      fs
        .readFileSync(table, "utf8")
        .replace(
          '    "Admin": object;\n',
          '    "Admin": object;\n' +
            '    "Animal": typeof import("../../../app/models/owner.js").Animal;\n' +
            '    "Dog": typeof import("../../../app/models/owner.js").Dog;\n' +
            '    "Owner": typeof import("../../../app/models/owner.js").Owner;\n' +
            '    "DogOwner": typeof import("../../../app/models/owner.js").DogOwner;\n',
        ),
    );
    const text = virtualize(dir, "app/models/owner.ts");
    expect(text).toMatch(/get pet\(\): import\("\.\/owner\.js"\)\.Dog \| null/);
  });

  test("does not redeclare an inherited target that only shares a short name", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    fs.writeFileSync(
      path.join(dir, "app/models/admin/post.ts"),
      'import { Base } from "@blazetrails/activerecord";\n' +
        'export class Post extends Base {\n  static {\n    this.belongsTo("author", { className: "::User" });\n  }\n}\n' +
        'export class Draft extends Post {\n  static {\n    this.belongsTo("author", { className: "User" });\n  }\n}\n',
    );
    const text = virtualize(dir);
    const draft = text.slice(text.indexOf("class Draft"));
    expect(draft).not.toMatch(/get author\(\)/);
  });

  test("falls through _klass when the top-level name is not a model", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const table = path.join(dir, ".trails/autoload/main/constants.generated.d.ts");
    fs.writeFileSync(
      table,
      fs
        .readFileSync(table, "utf8")
        .replace(/ {4}"User": typeof import\([^)]*\)\.User;\n/, '    "User": object;\n'),
    );
    expect(virtualize(dir, "app/models/admin/user.ts")).toMatch(
      /get user\(\): import\("\.\/user\.js"\)\.User \| null/,
    );
  });
});
