import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export const MODELS: Record<string, [string, string]> = {
  User: ["app/models/user.ts", "User"],
  Comment: ["app/models/comment.ts", "Comment"],
  "Admin::User": ["app/models/admin/user.ts", "User"],
  "Admin::Comment": ["app/models/admin/comment.ts", "Comment"],
  "Admin::Post": ["app/models/admin/post.ts", "Post"],
  Settings: ["app/models/settings.ts", "Settings"],
  Upload: ["app/models/upload.ts", "Upload"],
  "Admin::Draft": ["app/models/admin/draft.ts", "Draft"],
  "Admin::Note": ["app/models/admin/note.ts", "Note"],
};

const BODIES: Record<string, string> = {
  "Admin::Post":
    '    this.hasOne("banner", { through: "avatar", source: "image" });\n' +
    '    this.hasOne("avatar", { through: "author", source: "upload" });\n' +
    '    this.hasOne("reviewer", { through: "author", source: "upload", className: "::User" });\n' +
    '    this.hasMany("comments");\n' +
    '    this.belongsTo("user");\n' +
    '    this.belongsTo("author", { className: "::User" });\n' +
    '    this.hasOne("settings");\n' +
    '    this.hasMany("notes");\n' +
    '    this.hasMany("writers", { through: "comments" });\n' +
    '    this.hasMany("uploads", { through: "comments" });\n' +
    '    this.hasMany("files", { through: "comments", source: "file", sourceType: "Upload" });\n',
  User: '    this.hasMany("tales", { className: "Upload" });\n',
  "Admin::Draft":
    '    this.hasMany("tales", { through: "writers" });\n' +
    '    this.hasMany("editors", { through: "comments", source: "writer" });\n',
  Settings:
    '    this.hasMany("comments", { className: "Admin::Comment" });\n' +
    '    this.hasMany("users", { through: "comments" });\n',
  "Admin::Comment":
    '    this.belongsTo("writer", { className: "::User" });\n    this.belongsTo("user");\n',
  "Admin::User": '    this.belongsTo("user");\n',
};

export function writeApp(withTable: boolean): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "constant-table-")));
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  write(
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["app", "lib", ".trails/autoload/*/constants.generated.d.ts"],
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
    const superclass = cpath === "Admin::Draft" ? "Post" : "Base";
    const parent = cpath === "Admin::Note" ? "" : ` extends ${superclass}`;
    write(
      file,
      `import { ${superclass} } from "${superclass === "Post" ? "./post.js" : "@blazetrails/activerecord"}";\nexport class ${name}${parent} {\n${body}}\n`,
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
