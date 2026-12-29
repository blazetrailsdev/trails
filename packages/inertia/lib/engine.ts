import {
  ActionController,
  ActionDispatch,
  Executor,
  FlashHash,
  FlashNow,
  Mapper,
  type Request,
} from "@blazetrails/actionpack";
import { include, onLoad, prepend } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { rbFLoad, rbFRequire } from "@blazetrails/ruby-compat/load";
import "@blazetrails/trailties/trailties/action-controller";
import { Trails, type Application } from "@blazetrails/trailties";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import type { Controller as ControllerInstance } from "./base-prop.js";
import { Controller } from "./controller.js";
import { Devtools } from "./devtools.js";
import { InertiaDebugExceptions } from "./extensions/debug-exceptions.js";
import { InertiaMapper } from "./extensions/mapper.js";
import { InertiaRequest } from "./extensions/request.js";
import { FlashExtension } from "./flash-extension.js";
import { LiveBroadcastable } from "./live-broadcastable.js";
import { Middleware } from "./middleware.js";
import { InertiaRails } from "./namespaces.js";
import { Renderer, type RendererOptions } from "./renderer.js";

/** @missingRailsCall include — PERMANENT */
export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    for (const dir of ["app/channels", "app/controllers", "app/jobs"]) {
      this.config.paths().add(dir, { with: File.join(import.meta.dirname, dir), eagerLoad: true });
    }

    this.rakeTasks(async () => {
      await rbFLoad(
        File.join(
          import.meta.dirname,
          `tasks/inertia-rails.rake${File.extname(import.meta.filename)}`,
        ),
      );
    });

    this.initializer(
      "inertia_rails.configure_rails_initialization",
      { before: "build_middleware_stack" },
      (app: Application) => {
        app.middleware.insertAfter(Executor, Devtools.Middleware);
        app.middleware.use(Middleware);
      },
    );

    this.initializer("inertia_rails.live_frameworks", { before: "set_eager_load_paths" }, () => {
      for (const [dir, loaded] of [
        ["app/channels", constDefined(TopLevel, "ActionCable")],
        ["app/jobs", constDefined(TopLevel, "ActiveJob")],
      ] as const) {
        if (loaded) continue;

        Trails.autoloaders.main.doNotEagerLoad(File.join(import.meta.dirname, dir));
      }
    });

    this.initializer("inertia_rails.live_broadcastable", () => {
      onLoad("active_record", function (this: object) {
        include(this, LiveBroadcastable);
      });
    });

    this.initializer("inertia_rails.action_controller", () => {
      onLoad("action_controller_base", function (this: object) {
        include(this, Controller);
      });
    });

    this.initializer("inertia_rails.renderer", () => {
      onLoad("action_controller", () => {
        ActionController.Renderers.add(
          "inertia",
          async function (this: ControllerInstance, component: unknown, options: RendererOptions) {
            if (Object.hasOwn(options, "_inertiaLayout")) {
              options.layout = options._inertiaLayout;
              delete options._inertiaLayout;
            } else {
              delete options.layout;
            }

            const renderer = await Renderer.new(
              component,
              this,
              this.request,
              this.response,
              { call: (params) => this.render(params) },
              options,
            );
            return renderer.render();
          },
        );
      });
    });

    this.initializer("inertia_rails.flash_extension", () => {
      prepend(FlashHash, FlashExtension);
      prepend(FlashNow, FlashExtension);
    });

    this.initializer("inertia_rails.request", () => {
      include(ActionDispatch.Request, InertiaRequest);
    });

    this.initializer("inertia_rails.mapper", () => {
      include(Mapper, InertiaMapper);
      if (rbObjRespondTo(Mapper, "backtraceCleaner")) {
        Mapper.backtraceCleaner.addSilencer((path: string) =>
          /\/extensions\/mapper\.[jt]s$/.test(path),
        );
      }
    });

    this.initializer("inertia_rails.debug_exceptions", async () => {
      await rbFRequire(ActionDispatch.loadPath, "action_dispatch/middleware/debug_exceptions");
      prepend(ActionDispatch.DebugExceptions, InertiaDebugExceptions);
    });

    this.initializer("inertia_rails.devtools", (app: Application) => {
      const enabled = (_request: Request) => rtest(Devtools.isEnabled());

      app.routes().prepend(function (this: Mapper) {
        this.scope(
          Devtools.ROUTE_PREFIX,
          { format: false, defaults: { format: Symbol.for("json") }, constraints: enabled },
          () => {
            this.get("entries", {
              to: "inertia_rails/devtools/entries#index",
              as: null,
              internal: true,
            });
            this.get("entries/:id", {
              to: "inertia_rails/devtools/entries#show",
              as: null,
              internal: true,
            });
          },
        );
      });
    });
  }
}
InertiaRails.Engine = Engine;
