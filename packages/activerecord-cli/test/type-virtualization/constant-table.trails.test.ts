import * as fs from "node:fs";
import * as path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import ts5 from "typescript-5";
import { appModelsPlugin, init } from "../../lib/ts-plugin.js";
import { createArModelsPlugin } from "../../lib/tsc-wrapper/ar-models-plugin.js";
import { collectBaseDescendants } from "../../lib/type-virtualization/transitive-extends-walker.js";
import { MODELS, writeApp } from "../support/constant-table-app.js";

function virtualize(dir: string, relative = "app/models/admin/post.ts", root?: string): string {
  const {
    modelRegistry,
    defaultModels,
    modelFiles,
    superKeys,
    constantTable,
    inheritedDeclarations,
  } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
  const plugin = createArModelsPlugin({
    modelKeys: new Set(superKeys.keys()),
    modelRegistry,
    defaultModels,
    modelFiles,
    modelSuperKeys: superKeys,
    constantTable,
    inheritedDeclarations,
    root,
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
    expect(text).toMatch(/get avatar\(\): .*import\("\.\.\/user\.js"\)\.User\["upload"\]/);
    expect(text).toMatch(/get reviewer\(\): import\("\.\.\/user\.js"\)\.User \| null/);
    expect(text).toMatch(/get banner\(\): .*User\["upload"\].*\["image"\]/);
    expect(text).toMatch(/writers: .*AssociationProxy<import\("\.\.\/user\.js"\)\.User>/);
    expect(virtualize(dir, "app/models/settings.ts")).toMatch(
      /users: .*AssociationProxy<import\("\.\/user\.js"\)\.User>/,
    );
    const draft = virtualize(dir, "app/models/admin/draft.ts");
    expect(draft).toMatch(/tales: .*AssociationProxy<import\("\.\.\/upload\.js"\)\.Upload>/);
    expect(draft).toMatch(/editors: .*AssociationProxy<import\("\.\.\/user\.js"\)\.User>/);
    expect(text).toMatch(/uploads: .*AssociationProxy<Upload>/);
    expect(text).toMatch(/files: .*AssociationProxy<import\("\.\.\/upload\.js"\)\.Upload>/);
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

  test("imports no lone model the table puts in an unrelated namespace", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const file = path.join(dir, "app/models/user.ts");
    fs.writeFileSync(
      file,
      'import { Base } from "@blazetrails/activerecord";\nexport class User extends Base {\n  static {\n    this.hasMany("posts");\n    this.hasMany("uploads");\n  }\n}\n',
    );
    const table = path.join(dir, ".trails/autoload/main/constants.generated.d.ts");
    const names = [...Object.values(MODELS).map(([model]) => path.join(dir, model)), table];
    const files = new Map(names.map((name) => [name, fs.readFileSync(name, "utf8")]));
    const editor = appModelsPlugin(ts5, files).virtualize(file, files.get(file)!)!.ts;
    for (const text of [virtualize(dir, "app/models/user.ts"), editor]) {
      expect(text).not.toContain("admin/post.js");
      expect(text).toContain('import("./upload.js")');
    }
  });

  test("merges an engine's url helpers into a class its file does not export", () => {
    const dir = writeApp(false);
    dirs.push(dir);
    const files = new Map<string, string>();
    const write = (relative: string, text: string) => {
      const file = path.join(dir, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
      files.set(file, text);
      return file;
    };
    const members = "{ plansPath(...args: unknown[]): string; }";
    const row = (key: string) =>
      `export interface UrlHelpersIncluded {\n  "${key}": ${members};\n}\n`;
    const file = write("test/links.test.ts", "class LinksTest {}\nexport {};\n");
    write(".trails/routes-augmentation.d.ts", row("../test/links.test.js#LinksTest"));
    write("test/dummy/.trails/routes-augmentation.d.ts", row("../test/other.test.js#OtherTest"));
    const expected = `interface LinksTest ${members}\nclass LinksTest {}\nexport {};\n`;
    expect(appModelsPlugin(ts5, files).virtualize(file, files.get(file)!)!.ts).toBe(expected);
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
    expect(text).toContain('import type { Comment } from "./comment.js";');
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

describe("a className that is a Ruby constant path, without a table", () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  });

  const typed = (models: Record<string, string>, relative: string): string => {
    const dir = writeApp(false);
    dirs.push(dir);
    for (const [file, calls] of Object.entries(models)) {
      const name = path
        .basename(file, ".ts")
        .replace(/(^|-)(\w)/g, (_, _dash, c) => c.toUpperCase());
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(
        path.join(dir, file),
        `import { Base } from "@blazetrails/activerecord";\nexport class ${name} extends Base {\n  static {\n${calls}\n  }\n}\n`,
      );
    }
    return virtualize(dir, relative, dir);
  };
  const BOX = "app/models/home/box.ts";
  const shelves = {
    "app/models/shop/shelf.ts": "",
    "app/models/home/shelf.ts": "",
    "app/models/home/shop/shelf.ts": "",
    "lib/git_hub/shelf.ts": "",
  };
  const shelf = (file: string): string => `import("${file}/shelf.js").Shelf`;

  test.each([
    ["::Shop::Shelf", shelf("../shop")],
    ["Shop::Shelf", shelf("./shop")],
    ["::Home::Shelf", shelf(".")],
    ["GitHub::Shelf", shelf("../../../lib/git_hub")],
    ["::Shop::Gone", 'import("@blazetrails/activerecord").Base'],
  ])("types %s as the class at that path", (className, expected) => {
    const options = `{ className: "${className}" }`;
    const calls = [
      `this.belongsTo("a", ${options});`,
      `this.hasOne("b", ${options});`,
      `this.hasMany("cs", ${options});`,
      `this.hasAndBelongsToMany("ds", ${options});`,
      `this.hasMany("es", { through: "cs", source: "e", sourceType: "${className}" });`,
    ];
    const text = typed({ ...shelves, "app/models/home/box.ts": calls.join("\n") }, BOX);
    for (const name of ["a", "b"]) expect(text).toContain(`get ${name}(): ${expected} | null`);
    for (const name of ["cs", "ds", "es"]) {
      expect(text).toContain(
        `declare ${name}: import("@blazetrails/activerecord").AssociationProxy<${expected}>;`,
      );
    }
    expect(text.replaceAll(/"[^"]*::[^"]*"/g, "")).not.toContain("::");
  });

  test("follows a through whose models are named by path", () => {
    const models = {
      ...shelves,
      "app/models/shop/shelf.ts": 'this.belongsTo("label", { className: "::Print::Label" });',
      "app/models/print/label.ts": "",
      "app/models/label.ts": "",
      [BOX]:
        'this.belongsTo("shelf", { className: "::Shop::Shelf" });\n' +
        'this.hasOne("label", { through: "shelf" });\n' +
        'this.belongsTo("gone", { className: "::Gone::Shelf" });\n' +
        'this.hasOne("other", { through: "gone" });',
    };
    const text = typed(models, BOX);
    expect(text).toContain('get label(): import("../print/label.js").Label | null');
    expect(text).toContain('get other(): import("@blazetrails/activerecord").Base | null');
    expect(text).not.toContain("import type");
  });

  test("types a chain of throughs from an unknown path as Base, inherited ones included", () => {
    const gone = 'this.belongsTo("gone", { className: "::Gone::Shelf" });';
    const other = 'this.hasOne("other", { through: "gone" });';
    const models = {
      "app/models/other.ts": "",
      "app/models/home/other.ts": "",
      "app/models/shop/shelf.ts": 'this.belongsTo("other", { className: "::Gone::Other" });',
      "app/models/home/parent.ts": gone,
      "app/models/home/child.ts": `${other}\nthis.hasOne("nowhere", { through: "gone" });`,
      [BOX]:
        `${gone}\nthis.hasOne("mid", { through: "gone" });\n` +
        'this.hasOne("other", { through: "mid" });\n' +
        'this.belongsTo("shelf", { className: "::Shop::Shelf" });\n' +
        'this.hasOne("another", { through: "shelf", source: "other" });',
    };
    const base = 'import("@blazetrails/activerecord").Base | null |';
    const box = typed(models, BOX);
    for (const name of ["gone", "mid", "other", "another"]) {
      expect(box).toContain(`get ${name}(): ${base}`);
    }
    const dir = dirs.at(-1)!;
    const child = path.join(dir, "app/models/home/child.ts");
    const source = fs.readFileSync(child, "utf8");
    fs.writeFileSync(
      child,
      source
        .replace('{ Base } from "@blazetrails/activerecord"', '{ Parent } from "./parent.js"')
        .replace("extends Base", "extends Parent"),
    );
    const text = virtualize(dir, "app/models/home/child.ts", dir);
    for (const name of ["other", "nowhere"]) expect(text).toContain(`get ${name}(): ${base}`);
  });

  test("with a table, types a path the table does not hold as Base", () => {
    const dir = writeApp(true);
    dirs.push(dir);
    const post = path.join(dir, "app/models/admin/post.ts");
    fs.writeFileSync(
      post,
      fs
        .readFileSync(post, "utf8")
        .replaceAll('"::User"', '"::Gone::User"')
        .replace('"Upload"', '"::Gone"'),
    );
    const text = virtualize(dir);
    expect(text).toContain('get author(): import("@blazetrails/activerecord").Base | null');
    expect(text).toMatch(/files: .*AssociationProxy<import\("@blazetrails\/activerecord"\)\.Base>/);
  });
});
