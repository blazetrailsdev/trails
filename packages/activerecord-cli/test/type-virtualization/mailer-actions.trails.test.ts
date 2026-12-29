import tsLib from "typescript-5";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { createArTrailsProgram, getPreEmitDiagnostics } from "../../lib/tsc-wrapper/ar-program.js";
import { appModelsPlugin } from "../../lib/ts-plugin.js";

const APPLICATION_MAILER = `import { ActionMailer } from "@blazetrails/actionmailer";
export class ApplicationMailer extends ActionMailer.Base {}
`;
const POST_MAILER = `import { ApplicationMailer } from "./application-mailer.ts";
export class PostMailer extends ApplicationMailer {
  static helper(): void {}
  async published(title: string, count = 1): Promise<void> {
    void [title, count];
  }
  private secret(): void {}
  protected guarded(): void {}
}
export class Typed extends PostMailer {
  declare static note: (subject: string) => number;
  note(subject: string): void {
    void subject;
  }
}
`;

let dir: string;
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
};

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "mailer-actions-")));
  const compilerOptions = {
    module: "nodenext",
    strict: true,
    noEmit: true,
    allowImportingTsExtensions: true,
    types: [],
  };
  write("package.json", `{ "type": "module" }`);
  write("tsconfig.json", JSON.stringify({ compilerOptions, include: ["*.ts"] }));
  const actionmailer = "node_modules/@blazetrails/actionmailer/";
  write(
    `${actionmailer}package.json`,
    JSON.stringify({ name: "@blazetrails/actionmailer", type: "module", types: "dist/index.d.ts" }),
  );
  write(`${actionmailer}dist/base.d.ts`, "export declare class Base {}\n");
  write(
    `${actionmailer}dist/index.d.ts`,
    `import type { Base as Base_ } from "./base.js";
export declare const ActionMailer: { Base: typeof Base_ & { descendants: (typeof Base_)[] } };
export declare class MessageDelivery { deliverLater(): Promise<void>; }
`,
  );
  write("application-mailer.ts", APPLICATION_MAILER);
  write("post-mailer.ts", POST_MAILER);
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("mailer actions", () => {
  test("a mailer's public instance actions are callable as statics that return a MessageDelivery", () => {
    write(
      "caller.ts",
      `import { PostMailer, Typed } from "./post-mailer.ts";
await PostMailer.published("title").deliverLater();
await PostMailer.published("title", 2).deliverLater();
export const note: number = Typed.note("subject");
PostMailer.published(1);
PostMailer.secret();
PostMailer.guarded();
`,
    );
    const { program } = createArTrailsProgram(path.join(dir, "tsconfig.json"));
    expect(
      getPreEmitDiagnostics(program).map((d) => [
        path.basename(d.fileName!),
        d.startPosition!.line + 1,
        d.code,
      ]),
    ).toEqual([
      ["caller.ts", 5, 2345],
      ["caller.ts", 6, 2339],
      ["caller.ts", 7, 2339],
    ]);
  });

  test("a subclass may override an action with a narrower argument, as a method may", () => {
    write(
      "admin-mailer.ts",
      `import { ApplicationMailer } from "./application-mailer.ts";
export class User { declare name: string; }
export class Admin extends User { declare level: number; }
class UserMailer extends ApplicationMailer {
  welcome(user: User): void { void user; }
}
export class AdminMailer extends UserMailer {
  override welcome(admin: Admin): void { void admin; }
}
`,
    );
    write(
      "caller.ts",
      `import { Admin, AdminMailer, User } from "./admin-mailer.ts";
await AdminMailer.welcome(new Admin()).deliverLater();
AdminMailer.welcome(new User());
`,
    );
    const { program } = createArTrailsProgram(path.join(dir, "tsconfig.json"));
    expect(
      getPreEmitDiagnostics(program).map((d) => [
        path.basename(d.fileName!),
        d.startPosition!.line + 1,
        d.code,
      ]),
    ).toEqual([["caller.ts", 3, 2741]]);
  });

  test("the editor plugin adds the same statics", () => {
    const files = new Map(
      ["application-mailer.ts", "post-mailer.ts"].map((file) => [
        path.join(dir, file),
        fs.readFileSync(path.join(dir, file), "utf8"),
      ]),
    );
    const plugin = appModelsPlugin(tsLib, files);
    const mailer = path.join(dir, "post-mailer.ts");
    const { ts } = plugin.virtualize(mailer, files.get(mailer)!)!;
    expect(ts.match(/^ *declare static .*$/gm)).toEqual([
      `  declare static published: { published(...args: Parameters<PostMailer["published"]>): import("@blazetrails/actionmailer").MessageDelivery }["published"];`,
      `  declare static note: (subject: string) => number;`,
    ]);
  });
});
