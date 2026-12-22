import { Open3 } from "@blazetrails/ruby-compat/open3";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { describe, expect, it } from "vitest";

const APPLICATION = new URL("../trails-app/config/application.ts", import.meta.url).href;

describe("ParentMailerTest", () => {
  function bootWithAppParentMailer(firstReference: string) {
    const script = `
      import { registerHooks } from "node:module";
      registerHooks({
        resolve(specifier, context, nextResolve) {
          if (specifier.startsWith(".") && context.parentURL?.endsWith(".ts")) {
            specifier = specifier.replace(/\\.js$/, ".ts");
          }
          return nextResolve(specifier, context);
        },
      });
      await import(${JSON.stringify(APPLICATION)});
      const { Devise } = await import("@blazetrails/devise");
      const { constGet, rbAutoloadLoad } = await import("@blazetrails/ruby-compat/variable");
      const { Trails } = await import("@blazetrails/trailties");
      Devise.parentMailer = "ApplicationMailer";
      await Trails.application.initializeBang();
      let mod = Object;
      for (const name of ${JSON.stringify(firstReference)}.split("::")) {
        await rbAutoloadLoad(mod, name);
        mod = constGet(mod, name);
      }
      await rbAutoloadLoad(Devise, "Mailer");
      process.stdout.write(
        "invitationInstructions=" + ("invitationInstructions" in Devise.mailer.prototype),
      );
    `;
    return Open3.capture3(
      { TRAILS_ENV: "test" },
      getProcessAdapter().execPath!(),
      "--input-type=module",
      "-e",
      script,
      { chdir: import.meta.dirname },
    );
  }

  it("Devise.mailer resolves when the parent mailer is an app mailer", async () => {
    const [stdout, stderr, status] = await bootWithAppParentMailer("Devise::Mailer");
    expect(status.isSuccess(), stderr).toBeTruthy();
    expect(stdout).toMatch(/invitationInstructions=true$/);
  }, 60_000);

  it("the parent mailer can be the first mailer loaded, as with eager loading", async () => {
    const [stdout, stderr, status] = await bootWithAppParentMailer("ApplicationMailer");
    expect(status.isSuccess(), stderr).toBeTruthy();
    expect(stdout).toMatch(/invitationInstructions=true$/);
  }, 60_000);
});
