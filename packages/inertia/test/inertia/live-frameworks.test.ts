import { Open3 } from "@blazetrails/ruby-compat/open3";
import { getProcessAdapter } from "@blazetrails/ruby-compat/process-adapter";
import { describe, expect, it } from "vitest";

const LIBRARY = new URL("../../dist/index.js", import.meta.url).href;
const RESOLVER = `
  import { registerHooks } from "node:module";
  registerHooks({
    resolve: (specifier, context, next) =>
      next(specifier, specifier.startsWith("@blazetrails/") && context.parentURL?.includes("[eval") ? { ...context, parentURL: ${JSON.stringify(import.meta.url)} } : context),
  });
`;

const ENVIRONMENT = `
  const { Application, Trails } = await import("@blazetrails/trailties");
  await import("@blazetrails/trailties/trailties/active-model");
  await import("@blazetrails/trailties/trailties/action-controller");
  const { InertiaRails } = await import(${JSON.stringify(LIBRARY)});
  const { constDefined } = await import("@blazetrails/ruby-compat/include");
  const { TopLevel } = await import("@blazetrails/ruby-compat/object");
  const { ActionController } = await import("@blazetrails/actionpack");
  const { constSet } = await import("@blazetrails/ruby-compat/include");
  constSet(TopLevel, "ApplicationController", class extends ActionController.Base {});
  class Dummy extends Application {
    static {
      Application.register(this, process.cwd());
      this.config.loadDefaults("8.1");
      this.config.secretKeyBase = "secret";
    }
  }
  await Trails.application.initializeBang();
`;

describe("Live props and the frameworks they use", () => {
  async function boot(script: string) {
    const [output, status] = await Open3.capture2e(
      ...([
        { TRAILS_ENV: "test" },
        getProcessAdapter().execPath!(),
        "--input-type=module",
        "-e",
        `${RESOLVER}${script}\nprocess.stdout.write("booted");`,
      ] as unknown as [string]),
    );

    expect(status.isSuccess(), output).toBeTruthy();
    expect(output).toEndWith("booted");
  }

  it("eager loads an app without Action Cable and Active Job", { timeout: 60_000 }, async () => {
    await boot(`
      ${ENVIRONMENT}
      if (constDefined(TopLevel, "ActionCable")) throw new Error("Action Cable is loaded");
      if (constDefined(TopLevel, "ActiveJob")) throw new Error("Active Job is loaded");
      await Trails.autoloaders.main.eagerLoad();
    `);
  });

  // PERMANENT-SKIP: the classic autoloader is Rails < 7 only
  it.skip("eager loads an app without them on the classic autoloader", () => {});

  it(
    "eager loads the channel and job, and adds the model macros, in an app with them",
    { timeout: 60_000 },
    async () => {
      await boot(`
        await import("@blazetrails/trailties/trailties/active-job");
        await import("@blazetrails/actioncable/engine");
        ${ENVIRONMENT}
        const { ActiveRecord } = await import("@blazetrails/activerecord");
        const { isInclude } = await import("@blazetrails/ruby-compat/include");
        await Trails.autoloaders.main.eagerLoad();
        if (!InertiaRails.LiveChannel) throw new Error("channel not loaded");
        if (!InertiaRails.LiveBroadcastJob) throw new Error("job not loaded");
        if (typeof ActiveRecord.Base.inertiaBroadcasts !== "function") throw new Error("no model macros");
      `);
    },
  );
});
