import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { AppGenerator } from "../../lib/generators/trails/app/app-generator.js";

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const REQUESTS = `import { Trails } from "@blazetrails/trailties";
import { StringIO } from "@blazetrails/ruby-compat";

await import("./config/environment.ts");
const { User } = await import("./app/models/user.ts");

const app = Trails.application!;
const request = async (method: string, uri: string, env: Record<string, unknown> = {}) => {
  const [status, headers, chunks] = await app.call({
    REQUEST_METHOD: method,
    PATH_INFO: uri,
    QUERY_STRING: "",
    HTTP_HOST: "example.com",
    ...env,
  });
  let text = "";
  for await (const chunk of chunks as AsyncIterable<string>) text += chunk;
  await (chunks as { close?(): unknown }).close?.();
  return { status, headers: headers as Record<string, string>, text };
};

const field = (disposition: string, value: string) =>
  \`--AaB03x\\r\\nContent-Disposition: form-data; \${disposition}\\r\\n\\r\\n\${value}\\r\\n\`;
const body =
  field('name="user[name]"', "zomg") +
  field('name="user[avatar]"; filename="hello.txt"\\r\\nContent-Type: text/plain', "hello") +
  "--AaB03x--\\r\\n";
const create = await request("POST", "/users", {
  CONTENT_TYPE: "multipart/form-data; boundary=AaB03x",
  CONTENT_LENGTH: String(body.length),
  "rack.input": new StringIO(body),
});
const user = await User.first();
const attachment = await user?.avatar.attachment;
const blob = await attachment?.blob;

console.log(
  JSON.stringify({
    create,
    name: user?.name,
    upload: [blob?.filename.toString(), new TextDecoder().decode(await blob?.download())],
    manifest: await request("GET", "/manifest.json"),
    serviceWorker: await request("GET", "/service-worker.js"),
  }),
);
`;

describe("a generated app", () => {
  let root: string;
  let app: string;
  let result: {
    create: { status: number; headers: Record<string, string>; text: string };
    name: string;
    upload: string[];
    manifest: { status: number; headers: Record<string, string>; text: string };
    serviceWorker: { status: number; headers: Record<string, string>; text: string };
  };

  const node = (...args: string[]) => {
    const run = spawnSync(getProcessAdapter().execPath!(), args, {
      cwd: app,
      encoding: "utf8",
      env: { PATH: "", TRAILS_ENV: "test" },
    });
    expect(run.status, run.stdout + run.stderr).toBe(0);
    return run.stdout;
  };

  beforeAll(async () => {
    root = fs.mkdtempSync(path.join(PACKAGE_DIR, "tmp-generated-app-requests-"));
    app = path.join(root, "my-app");
    await new AppGenerator(
      ["my-app"],
      { skipInstall: true, database: "sqlite" },
      { destinationRoot: root },
    ).invokeAll();
    fs.mkdirSync(path.join(app, "node_modules/@blazetrails"), { recursive: true });
    const { dependencies } = JSON.parse(fs.readFileSync(path.join(app, "package.json"), "utf8"));
    for (const name of Object.keys(dependencies)) {
      if (!name.startsWith("@blazetrails/")) continue;
      fs.symlinkSync(
        path.resolve(PACKAGE_DIR, "..", name.slice("@blazetrails/".length)),
        path.join(app, "node_modules", name),
      );
    }

    const routes = path.join(app, "config/routes.ts");
    fs.writeFileSync(
      routes,
      fs.readFileSync(routes, "utf8").replace(/^( *)\/\/ (this\.get\(.*pwa#.*)$/gm, "$1$2"),
    );
    fs.writeFileSync(path.join(app, "requests.ts"), REQUESTS);
    node("bin/trails", "active-storage:install");
    node("bin/trails", "generate", "scaffold", "User", "name:string", "avatar:attachment");
    node(
      path.resolve(PACKAGE_DIR, "../trails-tsc/bin/trails-tsc-views.js"),
      ...["build", "--views", "app/views"],
    );
    node("bin/trails", "db:migrate");
    result = JSON.parse(node("requests.ts").trim().split("\n").at(-1)!);
  }, 240_000);

  afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

  it("creates a record with an uploaded file through its scaffold's create action", () => {
    expect(result.create.status, result.create.text).toBe(302);
    expect(result.create.headers.location).toBe("http://example.com/users/1");
    expect(result.name).toBe("zomg");
    expect(result.upload).toEqual(["hello.txt", "hello"]);
  });

  it("renders the manifest and the service worker from app/views/pwa", () => {
    expect(result.manifest.status, result.manifest.text).toBe(200);
    expect(result.manifest.headers["content-type"]).toMatch(/json/);
    expect(JSON.parse(result.manifest.text)).toMatchObject({ name: "MyApp", start_url: "/" });
    expect(result.serviceWorker.status, result.serviceWorker.text).toBe(200);
    expect(result.serviceWorker.headers["content-type"]).toMatch(/javascript/);
    expect(result.serviceWorker.text).toContain('self.addEventListener("push"');
  });
});
