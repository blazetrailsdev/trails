import { Mapper, type Request } from "@blazetrails/actionpack";
import { deepMerge, reverseMergeBang, toQuery } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import { EmberCli } from "./ember-cli.js";
import { EmberConstraint } from "./ember-constraint.js";
import { TrailingSlashConstraint } from "./trailing-slash-constraint.js";

export type EmberRouteOptions = Record<string, unknown>;

export function mountEmberApp(
  this: Mapper,
  appName: string,
  { to, ...options }: { to: string } & EmberRouteOptions,
): void {
  const routingOptions = deepMerge<EmberRouteOptions>(options, {
    defaults: { emberApp: appName, emberMountPoint: to },
  });

  reverseMergeBang(routingOptions, {
    controller: "ember_cli/ember",
    action: "index",
  });

  this.scope({ constraints: new EmberConstraint() }, () => {
    const redirectIfMissingTrailingSlash = {
      constraints: new TrailingSlashConstraint(),
      to: this.redirect((_: unknown, request: Request) =>
        File.join(request.path, `/?${toQuery(request.queryParameters)}`),
      ),
    };

    this.get(to, { ...redirectIfMissingTrailingSlash });
    this.get(File.join(to, "(*rest)"), { ...routingOptions });
  });

  this.mountEmberAssets(appName, { to });
}

export function mountEmberAssets(
  this: Mapper,
  appName: string,
  { to = "/" }: { to?: string } = {},
): void {
  const app = EmberCli.get(appName);

  if (app.isMountable()) {
    this.mount(app.toRack(), null, { at: to });
  }
}

include(Mapper, { mountEmberApp, mountEmberAssets });

declare module "@blazetrails/actionpack" {
  interface Mapper {
    mountEmberApp(appName: string, options: { to: string } & EmberRouteOptions): void;
    mountEmberAssets(appName: string, options?: { to?: string }): void;
  }
}
