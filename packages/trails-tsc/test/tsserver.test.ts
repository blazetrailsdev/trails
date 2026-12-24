import { describe, expect, it } from "vitest";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGES = path.resolve(import.meta.dirname, "../..");
const FIXTURE = path.join(import.meta.dirname, "plugins/fixtures/declare-free");
const TYPESCRIPT = path.dirname(fileURLToPath(import.meta.resolve("typescript-5/package.json")));

function installPackage(app: string, name: string): void {
  const source = path.join(PACKAGES, name);
  const manifest = JSON.parse(fs.readFileSync(path.join(source, "package.json"), "utf8")) as {
    files: string[];
  };
  const target = path.join(app, "node_modules/@blazetrails", name);
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(target);
  for (const file of ["package.json", ...manifest.files]) {
    if (file.startsWith("!")) continue;
    fs.cpSync(path.join(source, file), path.join(target, file), { recursive: true });
  }
}

function linkDependencies(app: string, name: string): void {
  const modules = path.join(PACKAGES, name, "node_modules");
  for (const scope of ["", "@blazetrails"]) {
    fs.mkdirSync(path.join(app, "node_modules", scope), { recursive: true });
    for (const entry of fs.readdirSync(path.join(modules, scope))) {
      const link = path.join(app, "node_modules", scope, entry);
      if (entry.startsWith(".") || entry === "@blazetrails" || fs.existsSync(link)) continue;
      fs.symlinkSync(fs.realpathSync(path.join(modules, scope, entry)), link);
    }
  }
}

async function quickInfo(app: string, file: string, expected: RegExp): Promise<string> {
  const tsserver = path.join(app, "node_modules/typescript-5/lib/tsserver.js");
  const args = ["--allowLocalPluginLoads", "--pluginProbeLocations", app];
  const child = spawn(
    process.execPath,
    [tsserver, ...args, "--disableAutomaticTypingAcquisition"],
    {
      cwd: app,
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  try {
    let seq = 0;
    const answers = new Map<number, (display: string) => void>();
    const send = (command: string, args: object): number => {
      child.stdin.write(
        `${JSON.stringify({ seq: ++seq, type: "request", command, arguments: args })}\n`,
      );
      return seq;
    };
    let buffered = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      const lines = (buffered + chunk).split("\n");
      buffered = lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("{")) continue;
        const message = JSON.parse(line) as {
          request_seq?: number;
          body?: { displayString?: string };
        };
        answers.get(message.request_seq!)?.(message.body?.displayString ?? "");
      }
    });
    const lines = fs.readFileSync(file, "utf8").split("\n");
    const line = lines.findIndex((text) => text.includes(".title"));
    send("open", { file });
    let display = "";
    for (const deadline = Date.now() + 40_000; Date.now() < deadline;) {
      display = await new Promise<string>((resolve) => {
        const offset = lines[line].indexOf(".title") + 2;
        answers.set(send("quickinfo", { file, line: line + 1, offset }), resolve);
      });
      if (expected.test(display)) break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return display;
  } finally {
    child.kill();
  }
}

describe("a stock TypeScript 5 tsserver", { timeout: 60_000 }, () => {
  it.each(["@blazetrails/trails-tsc/ts-plugin", "@blazetrails/activerecord-cli/ts-plugin"])(
    "types a schema attribute through %s from an installed package",
    async (plugin) => {
      const app = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "trails-tsserver-")));
      try {
        fs.cpSync(FIXTURE, app, { recursive: true });
        for (const name of ["trails-tsc", "activerecord-cli"]) linkDependencies(app, name);
        for (const name of ["trails-tsc", "activerecord-cli"]) installPackage(app, name);
        const typescript = path.join(app, "node_modules/typescript-5");
        fs.rmSync(typescript, { force: true });
        fs.cpSync(TYPESCRIPT, typescript, { recursive: true });
        const configPath = path.join(app, "tsconfig.json");
        const config = JSON.parse(fs.readFileSync(configPath, "utf8")) as {
          compilerOptions: object;
        };
        Object.assign(config.compilerOptions, { plugins: [{ name: plugin }] });
        fs.writeFileSync(configPath, JSON.stringify(config));
        const model = path.join(app, "app/models/post.ts");
        fs.appendFileSync(model, "export const title = new Post().title;\n");
        const type = /Post\.title: string \| null/u;
        expect(await quickInfo(app, model, type)).toMatch(type);
      } finally {
        fs.rmSync(app, { recursive: true, force: true });
      }
    },
  );
});
