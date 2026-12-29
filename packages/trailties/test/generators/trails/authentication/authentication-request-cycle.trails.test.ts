import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { AppGenerator } from "../../../../lib/generators/trails/app/app-generator.js";
import { AuthenticationGenerator } from "../../../../lib/generators/trails/authentication/authentication-generator.js";
import "../../../../lib/trailties/action-mailer.js";

const PACKAGE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

const REQUEST_CYCLE = `import { Trails } from "@blazetrails/trailties";
import { StringIO } from "@blazetrails/ruby-compat";
import type { TestAdapter } from "@blazetrails/activejob/queue-adapters/test-adapter";

await import("./config/environment.ts");
const { User } = await import("./app/models/user.ts");
const { Session } = await import("./app/models/session.ts");

await User.create({ email_address: "one@example.com", password: "password" });

const app = Trails.application!;
const request = async (method: string, uri: string, env: Record<string, unknown> = {}) => {
  const [path, query = ""] = uri.split("?");
  const [status, headers, chunks] = await app.call({
    REQUEST_METHOD: method,
    PATH_INFO: path,
    QUERY_STRING: query,
    HTTP_HOST: "example.com",
    ...env,
  });
  let text = "";
  for await (const chunk of chunks as AsyncIterable<string>) text += chunk;
  await (chunks as { close?(): unknown }).close?.();
  const setCookies = [(headers as Record<string, string | string[]>)["set-cookie"] ?? []].flat();
  return { status, headers: headers as Record<string, string>, setCookies, text };
};
const cookieHeader = (setCookies: string[]) =>
  setCookies.map((setCookie) => setCookie.split(";")[0]).join("; ");

const body = "email_address=one%40example.com&password=password";
const signIn = await request("POST", "/session", {
  CONTENT_TYPE: "application/x-www-form-urlencoded",
  CONTENT_LENGTH: String(body.length),
  "rack.input": new StringIO(body),
});
const cookie = cookieHeader(signIn.setCookies);
const sessionsAfterSignIn = await Session.count();

const { ActionMailer } = await import("@blazetrails/actionmailer");
const { ActiveJob } = await import("@blazetrails/activejob");
(ActiveJob.Base.queueAdapter as TestAdapter).performEnqueuedJobs = true;
const resetBody = "email_address=one%40example.com";
const reset = await request("POST", "/passwords", {
  CONTENT_TYPE: "application/x-www-form-urlencoded",
  CONTENT_LENGTH: String(resetBody.length),
  "rack.input": new StringIO(resetBody),
});
const deliveries = ActionMailer.Base.deliveries.map((mail) => ({
  to: mail.to(),
  from: mail.from(),
  subject: mail.subject(),
}));

const anonymous = await request("DELETE", "/session");
const sessionsAfterAnonymous = await Session.count();

const currentUser = await request("GET", "/protected", { HTTP_COOKIE: cookie });

const signOut = await request("DELETE", "/session", { HTTP_COOKIE: cookie });
const sessionsAfterSignOut = await Session.count();

const guarded = await request("GET", "/protected?page=2");
const returned = await request("POST", "/session", {
  CONTENT_TYPE: "application/x-www-form-urlencoded",
  CONTENT_LENGTH: String(body.length),
  HTTP_COOKIE: cookieHeader(guarded.setCookies),
  "rack.input": new StringIO(body),
});

console.log(
  JSON.stringify({
    signIn,
    reset,
    deliveries,
    sessionsAfterSignIn,
    anonymous,
    sessionsAfterAnonymous,
    signOut,
    sessionsAfterSignOut,
    currentUser,
    guarded,
    returned,
  }),
);`;

const PROTECTED_CONTROLLER = `import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";

export class ProtectedController extends ApplicationController {
  async index(): Promise<void> {
    await this.render({ plain: (await Current.user)?.email_address });
  }
}
`;

describe("AuthenticationGenerator in a generated app", () => {
  it("signs in, resumes the session from its signed cookie, and signs out", async () => {
    const root = fs.mkdtempSync(path.join(PACKAGE_DIR, "tmp-auth-request-cycle-"));
    try {
      await new AppGenerator(
        ["my-app"],
        { skipInstall: true, database: "sqlite", skipActionMailer: false },
        { destinationRoot: root },
      ).invokeAll();
      const app = path.join(root, "my-app");
      fs.mkdirSync(path.join(app, "node_modules/@blazetrails"), { recursive: true });
      const { dependencies } = JSON.parse(fs.readFileSync(path.join(app, "package.json"), "utf8"));
      for (const name of [...Object.keys(dependencies), "@blazetrails/bcrypt"]) {
        if (!name.startsWith("@blazetrails/")) continue;
        fs.symlinkSync(
          path.resolve(PACKAGE_DIR, "..", name.slice("@blazetrails/".length)),
          path.join(app, "node_modules", name),
        );
      }
      const generator = new AuthenticationGenerator([], {}, { destinationRoot: app });
      const installCommand = generator.installCommand.bind(generator);
      generator.installCommand = async (command, ...rest) => {
        if (command !== "add @blazetrails/bcrypt") return installCommand(command, ...rest);
        const manifest = JSON.parse(fs.readFileSync(path.join(app, "package.json"), "utf8"));
        manifest.dependencies["@blazetrails/bcrypt"] = "*";
        fs.writeFileSync(path.join(app, "package.json"), JSON.stringify(manifest, null, 2));
      };
      await generator.invokeAll();
      fs.writeFileSync(path.join(app, "request-cycle.ts"), REQUEST_CYCLE);

      fs.writeFileSync(
        path.join(app, "app/controllers/protected-controller.ts"),
        PROTECTED_CONTROLLER,
      );
      const routes = path.join(app, "config/routes.ts");
      fs.writeFileSync(
        routes,
        fs
          .readFileSync(routes, "utf8")
          .replace(
            "draw(function () {\n",
            'draw(function () {\n  this.root("protected#index");\n  this.get("protected", { to: "protected#index" });\n',
          ),
      );

      const node = (args: string[]) =>
        spawnSync(getProcessAdapter().execPath!(), args, {
          cwd: app,
          encoding: "utf8",
          env: { PATH: "", TRAILS_ENV: "test" },
        });
      const views = node([
        path.resolve(PACKAGE_DIR, "../trails-tsc/bin/trails-tsc-views.js"),
        ...["build", "--views", "app/views"],
      ]);
      expect(views.status).toBe(0);
      const migrate = node([path.join(app, "bin", "trails"), "db:migrate"]);
      expect(migrate.status).toBe(0);

      const run = node([path.join(app, "request-cycle.ts")]);
      expect(run.status, run.stderr).toBe(0);
      const result = JSON.parse(run.stdout.trim().split("\n").at(-1)!);

      expect(result.signIn.status).toBe(302);
      expect(result.signIn.headers.location).toBe("http://example.com/");
      const signedCookie = result.signIn.setCookies.find((c: string) =>
        c.startsWith("session_id="),
      );
      expect(signedCookie).toMatch(/^session_id=[^;]+--[0-9a-f]+;/);
      expect(signedCookie).toMatch(/; httponly; samesite=lax/);
      const expires = /expires=([^;]+)/.exec(signedCookie)![1];
      expect(new Date(expires).getUTCFullYear()).toBeGreaterThan(new Date().getUTCFullYear() + 19);
      expect(result.sessionsAfterSignIn).toBe(1);

      expect(result.reset.status).toBe(302);
      expect(result.reset.headers.location).toBe("http://example.com/session/new");
      expect(result.deliveries).toEqual([
        { to: ["one@example.com"], from: ["from@example.com"], subject: "Reset your password" },
      ]);

      expect(result.anonymous.status).toBe(302);
      expect(result.anonymous.headers.location).toBe("http://example.com/session/new");
      expect(result.sessionsAfterAnonymous).toBe(1);

      expect(result.signOut.status).toBe(303);
      expect(result.signOut.headers.location).toBe("http://example.com/session/new");
      expect(result.signOut.setCookies).toContainEqual(
        expect.stringMatching(/^session_id=; .*max-age=0/),
      );
      expect(result.sessionsAfterSignOut).toBe(0);

      expect(result.currentUser).toMatchObject({ status: 200, text: "one@example.com" });
      expect(result.guarded).toMatchObject({
        status: 302,
        headers: { location: "http://example.com/session/new" },
      });
      expect(result.returned.status).toBe(302);
      expect(result.returned.headers.location).toBe("http://example.com/protected?page=2");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }, 180_000);
});
