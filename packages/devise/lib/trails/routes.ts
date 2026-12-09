import { Mapper, RouteSet as RoutingRouteSet, type RouteOptions } from "@blazetrails/actionpack";
import {
  TopLevel,
  camelize,
  classify,
  extractOptionsBang,
  isPresent,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { slice } from "@blazetrails/ruby-compat/hash";
import { defineModule, prepend, rbCallSuper, rbObjDup } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import { NameError } from "@blazetrails/ruby-compat/name-error";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbFSend, rbInspect, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { SecureRandom } from "@blazetrails/ruby-compat/secure-random";
import { strSqueeze } from "@blazetrails/ruby-compat/string/tr";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import type { Mapping } from "../mapping.js";
import { Devise } from "../namespaces.js";

type Scope = Mapper["_scope"];
type Block = (this: Mapper) => void;
type Options = Record<string, unknown>;
type Controllers = Mapping["controllers"];
type Request = { env: Record<string, unknown> };
type UserBlock = (user: unknown) => unknown;

interface OmniAuthConfig {
  pathPrefix: string | null;
  allowedRequestMethods: string[];
}

interface RouteSetHost {
  _deviseFinalized?: boolean;
}

declare module "@blazetrails/actionpack" {
  interface Mapper {
    /** @internal */
    _deviseFinalized?: boolean;
    deviseFor(...resources: (string | Options)[]): void;
    authenticate(scope: string | null | Block, block?: UserBlock | null | Block, blk?: Block): void;
    authenticated(
      scope: string | null | Block,
      block?: UserBlock | null | Block,
      blk?: Block,
    ): void;
    unauthenticated(scope: string | null | Block, blk?: Block): void;
    deviseScope(scope: string, blk: Block): void;
    as(scope: string, blk: Block): void;
    /** @internal */
    deviseSession(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    devisePassword(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    deviseConfirmation(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    deviseUnlock(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    deviseRegistration(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    deviseOmniauthCallback(mapping: Mapping, controllers: Controllers): void;
    /** @internal */
    withDeviseExclusiveScope(newPath: string, newAs: string, options: Options, blk: Block): void;
    /** @internal */
    constraintsFor(
      methodToApply: "authenticateBang" | "isAuthenticate",
      scope: string | null,
      block: UserBlock | null,
      blk: Block,
    ): void;
    /** @internal */
    setOmniauthPathPrefixBang(pathPrefix: string): void;
    /** @internal */
    raiseNoSecretKey(): never;
    /** @internal */
    raiseNoDeviseMethodErrorBang(klass: string): never;
  }
}

export function finalizeBang(this: RouteSetHost): unknown {
  const result = rbCallSuper(this, finalizeBang);
  this._deviseFinalized ||= (() => {
    if (
      Devise.routerName == null &&
      Object.hasOwn(this, "_deviseFinalized") &&
      (this as unknown) !== TopLevel.Trails!.application?.routes()
    ) {
      warn(
        "[DEVISE] We have detected that you are using devise_for inside engine routes. " +
          "In this case, you probably want to set Devise.router_name = MOUNT_POINT, where " +
          "MOUNT_POINT is a symbol representing where this engine will be mounted at. For " +
          "now Devise will default the mount point to :main_app. You can explicitly set it" +
          " to :main_app as well in case you want to keep the current behavior.",
      );
    }

    Devise.configureWardenBang();
    Devise.regenerateHelpersBang();
    return true;
  })();
  return result;
}

export const RouteSet = defineModule({ finalizeBang });

Devise.RouteSet = RouteSet;

prepend(RoutingRouteSet, RouteSet);

rbModDefineMethod(
  Mapper,
  "deviseFor",
  function (this: Mapper, ...resources: (string | Options)[]): void {
    this._deviseFinalized = false;
    if (Devise.secretKey == null) this.raiseNoSecretKey();
    const options: Options = extractOptionsBang(resources);

    if (isPresent(this._scope.get("as"))) options.as ??= this._scope.get("as");
    if (isPresent(this._scope.get("module"))) options.module ??= this._scope.get("module");
    if (isPresent(this._scope.get("path"))) options.pathPrefix ??= this._scope.get("path");
    options.pathNames = {
      ...(this._scope.get("pathNames") ?? {}),
      ...(options.pathNames ?? {}),
    };
    options.constraints = {
      ...(this._scope.get("constraints") ?? {}),
      ...(options.constraints ?? {}),
    };
    options.defaults = {
      ...(this._scope.get("defaults") ?? {}),
      ...(options.defaults ?? {}),
    };
    options.options = this._scope.get("options") ?? {};

    for (const resource of resources as string[]) {
      const mapping = Devise.addMapping(resource, options);

      try {
        if (!rbObjRespondTo(mapping.to, "devise")) {
          this.raiseNoDeviseMethodErrorBang(mapping.className);
        }
      } catch (e) {
        if (e instanceof NameError) {
          if (mapping.className !== classify(resource)) throw e;
          warn(
            `[WARNING] You provided devise_for :${resource} but there is ` +
              `no model ${mapping.className} defined in your application`,
          );
          continue;
        } else if (e instanceof NoMethodError) {
          if (!e.message.includes("undefined method `devise'")) throw e;
          this.raiseNoDeviseMethodErrorBang(mapping.className);
        } else {
          throw e;
        }
      }

      const controllers = options.controllers as Options | undefined;
      if (controllers != null && controllers.omniauthCallbacks != null) {
        if (!(mapping as unknown as { isOmniauthable(): boolean }).isOmniauthable()) {
          throw new ArgumentError(
            "Mapping omniauth_callbacks on a resource that is not omniauthable\n" +
              `Please add \`devise :omniauthable\` to the \`${mapping.className}\` model`,
          );
        }
      }

      const routes = mapping.usedRoutes;

      this.deviseScope(mapping.name, () => {
        this.withDeviseExclusiveScope(mapping.fullpath, mapping.name, options, () => {
          for (const mod of routes) {
            rbFSend(this, `devise${camelize(mod)}`, mapping, mapping.controllers);
          }
        });
      });
    }
  },
);

rbModDefineMethod(
  Mapper,
  "authenticate",
  function (
    this: Mapper,
    scope: string | null | Block = null,
    block: UserBlock | null | Block = null,
    blk?: Block,
  ): void {
    if (blk === undefined) {
      if (typeof block === "function") [block, blk] = [null, block as Block];
      else [scope, blk] = [null, scope as Block];
    }
    this.constraintsFor("authenticateBang", scope as string | null, block, () => {
      blk.call(this);
    });
  },
);

rbModDefineMethod(
  Mapper,
  "authenticated",
  function (
    this: Mapper,
    scope: string | null | Block = null,
    block: UserBlock | null | Block = null,
    blk?: Block,
  ): void {
    if (blk === undefined) {
      if (typeof block === "function") [block, blk] = [null, block as Block];
      else [scope, blk] = [null, scope as Block];
    }
    this.constraintsFor("isAuthenticate", scope as string | null, block, () => {
      blk.call(this);
    });
  },
);

rbModDefineMethod(
  Mapper,
  "unauthenticated",
  function (this: Mapper, scope: string | null | Block = null, blk?: Block): void {
    if (blk === undefined) [scope, blk] = [null, scope as Block];
    const constraint: (request: Request) => unknown = async (request) => {
      return !(await (request.env["warden"] as WardenProxy).isAuthenticate({ scope }));
    };

    this.constraints(constraint, () => {
      blk.call(this);
    });
  },
);

rbModDefineMethod(Mapper, "deviseScope", function (this: Mapper, scope: string, blk: Block): void {
  const constraint = (request: Request) => {
    request.env["devise.mapping"] = Devise.mappings[scope];
    return true;
  };

  this.constraints(constraint, () => {
    blk.call(this);
  });
});
rbModDefineMethod(Mapper, "as", Mapper.prototype.deviseScope);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseSession",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource(
      "session",
      { only: [], controller: controllers.get("sessions"), path: "" },
      () => {
        this.get(":new", { path: mapping.pathNames.get("signIn"), as: "new" });
        this.post(":create", { path: mapping.pathNames.get("signIn") });
        this.match(":destroy", {
          path: mapping.pathNames.get("signOut"),
          as: "destroy",
          via: mapping.signOutVia,
        });
      },
    );
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "devisePassword",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource("password", {
      only: ["new", "create", "edit", "update"],
      path: mapping.pathNames.get("password"),
      controller: controllers.get("passwords"),
    });
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseConfirmation",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    this.resource("confirmation", {
      only: ["new", "create", "show"],
      path: mapping.pathNames.get("confirmation"),
      controller: controllers.get("confirmations"),
    });
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseUnlock",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    const to = mapping.to as unknown as { isUnlockStrategyEnabled(strategy: string): boolean };
    if (to.isUnlockStrategyEnabled("email")) {
      this.resource("unlock", {
        only: ["new", "create", "show"],
        path: mapping.pathNames.get("unlock"),
        controller: controllers.get("unlocks"),
      });
    }
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseRegistration",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    const pathNames = {
      new: mapping.pathNames.get("signUp")!,
      edit: mapping.pathNames.get("edit")!,
      cancel: mapping.pathNames.get("cancel")!,
    };

    const options: RouteOptions = {
      only: ["new", "create", "edit", "update", "destroy"],
      path: mapping.pathNames.get("registration"),
      pathNames: pathNames,
      controller: controllers.get("registrations"),
    };

    this.resource("registration", options, () => {
      this.get(":cancel");
    });
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "deviseOmniauthCallback",
  function (this: Mapper, mapping: Mapping, controllers: Controllers): void {
    let currentScope!: Scope;
    try {
      if (/:[a-zA-Z_]/.test(mapping.fullpath)) {
        throw new RuntimeError(
          `Devise does not support scoping OmniAuth callbacks under a dynamic segment
and you have set ${rbInspect(mapping.fullpath)}. You can work around by passing
\`skip: :omniauth_callbacks\` to the \`devise_for\` call and extract omniauth
options to another \`devise_for\` call outside the scope. Here is an example:

    devise_for :users, only: :omniauth_callbacks, controllers: {omniauth_callbacks: 'users/omniauth_callbacks'}

    scope '/(:locale)', locale: /ru|en/ do
      devise_for :users, skip: :omniauth_callbacks
    end
`,
        );
      }
      currentScope = rbObjDup(this._scope);
      if (rbObjRespondTo(this._scope, "new")) {
        this._scope = this._scope.new({ path: null });
      } else {
        (this._scope as unknown as Options).path = null;
      }
      const pathPrefix =
        Devise.omniauthPathPrefix ?? strSqueeze(`/${mapping.fullpath}/auth`, ["/"]);

      this.setOmniauthPathPrefixBang(pathPrefix);

      const to = mapping.to as unknown as { omniauthProviders: string[] };
      for (const provider of to.omniauthProviders) {
        this.match(`${pathPrefix}/${provider}`, {
          to: `${controllers.get("omniauthCallbacks")}#passthru`,
          as: `${provider}_omniauth_authorize`,
          via: (TopLevel as unknown as { OmniAuth: { config: OmniAuthConfig } }).OmniAuth.config
            .allowedRequestMethods,
        });

        this.match(`${pathPrefix}/${provider}/callback`, {
          to: `${controllers.get("omniauthCallbacks")}#${provider}`,
          as: `${provider}_omniauth_callback`,
          via: ["get", "post"],
        });
      }
    } finally {
      this._scope = currentScope;
    }
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "withDeviseExclusiveScope",
  function (this: Mapper, newPath: string, newAs: string, options: Options, blk: Block): void {
    const currentScope = rbObjDup(this._scope);
    try {
      const exclusive: Options = { as: newAs, path: newPath, module: null };
      Object.assign(exclusive, slice(options, "constraints", "format", "defaults", "options"));

      if (rbObjRespondTo(this._scope, "new")) {
        this._scope = this._scope.new(exclusive);
      } else {
        for (const [key, value] of Object.entries(exclusive)) {
          (this._scope as unknown as Options)[key] = value;
        }
      }
      blk.call(this);
    } finally {
      this._scope = currentScope;
    }
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "constraintsFor",
  function (
    this: Mapper,
    methodToApply: "authenticateBang" | "isAuthenticate",
    scope: string | null = null,
    block: UserBlock | null = null,
    blk: Block,
  ): void {
    const constraint: (request: Request) => unknown = async (request) => {
      const warden = request.env["warden"] as WardenProxy;
      const applied = await warden[methodToApply]({ scope: scope });
      return (
        applied != null &&
        applied !== false &&
        (block == null || rbProcCall(block, await warden.user(scope)))
      );
    };

    this.constraints(constraint, () => {
      blk.call(this);
    });
  },
);

/** @internal */
rbModDefineMethod(
  Mapper,
  "setOmniauthPathPrefixBang",
  function (this: Mapper, pathPrefix: string): void {
    const config = (TopLevel as unknown as { OmniAuth: { config: OmniAuthConfig } }).OmniAuth
      .config;
    if (config.pathPrefix != null && config.pathPrefix !== pathPrefix) {
      throw new RuntimeError(
        "Wrong OmniAuth configuration. If you are getting this exception, it means that either:\n\n" +
          "1) You are manually setting OmniAuth.config.path_prefix and it doesn't match the Devise one\n" +
          "2) You are setting :omniauthable in more than one model\n" +
          "3) You changed your Devise routes/OmniAuth setting and haven't restarted your server",
      );
    } else {
      config.pathPrefix = pathPrefix;
    }
  },
);

/** @internal */
rbModDefineMethod(Mapper, "raiseNoSecretKey", function (this: Mapper): never {
  throw new RuntimeError(
    `Devise.secret_key was not set. Please add the following to your Devise initializer:

  config.secretKey = '${SecureRandom.hex(64)}'

Please ensure you restarted your application after installing Devise or setting the key.
`,
  );
});

/** @internal */
rbModDefineMethod(
  Mapper,
  "raiseNoDeviseMethodErrorBang",
  function (this: Mapper, klass: string): never {
    throw new RuntimeError(
      `${klass} does not respond to 'devise' method. This usually means you haven't ` +
        "loaded your ORM file or it's being loaded too late. To fix it, be sure to require 'devise/orm/YOUR_ORM' " +
        "inside 'config/initializers/devise.rb' or before your application definition in 'config/application.rb'",
    );
  },
);
