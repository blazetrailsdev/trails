import {
  Concern,
  I18n,
  camelize,
  extend,
  extractOptionsBang,
  type Extended,
  onLoad,
  pluralize,
  Tryable,
} from "@blazetrails/activesupport";
import { aryDelete } from "@blazetrails/ruby-compat/array";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { classModule, include, rbCallSuper, reopenable } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/method-cache";
import {
  rbDeclareIvar,
  rbFSend,
  rbObjIvarSet,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import type { Mapping } from "../mapping.js";
import type { ParameterSanitizer } from "../parameter-sanitizer.js";
import { Devise } from "../namespaces.js";
import { SignInOut } from "./sign-in-out.js";
import { StoreLocation } from "./store-location.js";

type Options = Record<string, unknown>;

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      warden: WardenProxy;
      deviseParameterSanitizer(): ParameterSanitizer;
      afterSignInPathFor(resourceOrScope: unknown): Promise<string>;
      afterSignOutPathFor(resourceOrScope: unknown): string;
      isNavigationalFormat(): boolean;
      isFlashingFormat(): boolean;
      signIn(resourceOrScope: unknown, ...args: unknown[]): Promise<unknown>;
      signOut(resourceOrScope?: unknown): Promise<boolean>;
      signInAndRedirect(resourceOrScope: unknown, ...args: unknown[]): Promise<number>;
      signOutAndRedirect(resourceOrScope: unknown): Promise<number>;
      isSignedIn(scope?: string | null): Promise<boolean>;
      signedInRootPath(resourceOrScope: unknown): string;
      expireDataAfterSignInBang(): Promise<void>;
      bypassSignIn(resource: unknown, options?: { scope?: string | null }): Promise<unknown>;
    }

    namespace Base {
      const deviseGroup: Extended<typeof ClassMethods>["deviseGroup"];
    }
    namespace API {
      const deviseGroup: Extended<typeof ClassMethods>["deviseGroup"];
    }
  }
}

interface HelpersClass {
  helperMethod(...methods: string[]): void;
}

interface Request {
  env: Record<string, unknown>;
  format(): unknown;
}

interface Host extends Helpers {
  request: Request;
  [currentIvar: `_current${string}`]: unknown;
  rootPath?(): string;
  params: ConstructorParameters<typeof ParameterSanitizer>[2];
  resourceClass(): ConstructorParameters<typeof ParameterSanitizer>[0];
  resourceName(): string;
  redirectTo(options: unknown): number | Promise<number>;
  storedLocationFor(resourceOrScope: unknown): Promise<unknown>;
  signIn(resourceOrScope: unknown, ...args: unknown[]): Promise<unknown>;
  signOut(resourceOrScope?: unknown): Promise<boolean>;
  signOutAllScopes(lock?: boolean): Promise<boolean>;
}

export class MissingWarden extends StandardError {
  constructor() {
    super(
      "Devise could not find the `Warden::Proxy` instance on your request environment.\n" +
        "Make sure that your application is loading Devise and Warden as expected and that " +
        "the `Warden::Manager` middleware is present in your middleware stack.\n" +
        "If you are seeing this on one of your tests, ensure that your tests are either " +
        "executing the Rails middleware stack or that your tests are using the `Devise::Test::ControllerHelpers` " +
        "module to inject the `request.env['warden']` object for you.",
    );
  }
}

export function logProcessAction(this: object, payload: Options): unknown {
  if (!rtest(payload.exception)) payload.status ??= 401;
  return rbCallSuper(this, logProcessAction, payload);
}

export const ClassMethods = {
  deviseGroup(this: HelpersClass, groupName: string, opts: { contains: string[] }): void {
    const group = camelize(groupName);
    const groups = camelize(pluralize(groupName));
    const contains = opts.contains;

    rbModDefineMethod(
      this,
      `authenticate${group}Bang`,
      async function (this: Host, favorite: string | null = null, opts: Options = {}) {
        if (!(await rbFSend(this, `is${group}SignedIn`))) {
          const mappings: (string | null)[] = [...contains];
          if (favorite != null) mappings.unshift(aryDelete(mappings, favorite) ?? null);
          for (const mapping of mappings) {
            opts.scope = mapping;
            opts.locale = I18n.locale();
            if (!this.isDeviseController() || rtest(hashDelete(opts, "force"))) {
              await this.warden.authenticateBang(opts);
            }
          }
        }
      },
    );

    rbModDefineMethod(this, `is${group}SignedIn`, async function (this: Host) {
      for (const mapping of contains) {
        if (await this.warden.isAuthenticate({ scope: mapping })) return true;
      }
      return false;
    });

    rbModDefineMethod(
      this,
      `current${group}`,
      async function (this: Host, favorite: string | null = null) {
        const mappings: (string | null)[] = [...contains];
        if (favorite != null) mappings.unshift(aryDelete(mappings, favorite) ?? null);
        for (const mapping of mappings) {
          const current = await this.warden.authenticate({ scope: mapping });
          if (rtest(current)) return current;
        }
        return null;
      },
    );

    rbModDefineMethod(this, `current${groups}`, async function (this: Host) {
      const currents = [];
      for (const mapping of contains) {
        currents.push(await this.warden.authenticate({ scope: mapping }));
      }
      return currents.filter((current) => current != null);
    });

    if (rbObjRespondTo(this, "helperMethod")) {
      this.helperMethod(`current${group}`, `current${groups}`, `is${group}SignedIn`);
    }
  },

  logProcessAction,
};

export class Helpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly [reopenable] = true;

  declare static ClassMethods: typeof ClassMethods;

  /** @internal */
  private _deviseParameterSanitizer?: unknown;
  /** @internal */
  private _requestFormat?: unknown;

  static defineHelpers(mapping: Mapping): void {
    const scope = mapping.name;
    const name = camelize(scope);

    rbModDefineMethod(
      this,
      `authenticate${name}Bang`,
      async function (this: Host, opts: Options = {}) {
        opts.scope = scope;
        opts.locale = I18n.locale();
        if (!this.isDeviseController() || rtest(hashDelete(opts, "force"))) {
          return await this.warden.authenticateBang(opts);
        }
      },
    );

    rbModDefineMethod(this, `is${name}SignedIn`, async function (this: Host) {
      return rtest(await rbFSend(this, `current${name}`));
    });

    rbDeclareIvar(this, `@current_${scope}`, `_current${name}`);
    rbModDefineMethod(this, `current${name}`, async function (this: Host) {
      return (this[`_current${name}`] ??= await this.warden.authenticate({ scope: scope }));
    });

    rbModDefineMethod(this, `${camelize(scope, "lower")}Session`, async function (this: Host) {
      const current = await rbFSend(this, `current${name}`);
      return rtest(current) ? await this.warden.session(scope) : current;
    });

    onLoad("action_controller", function (this: HelpersClass) {
      if (rbObjRespondTo(this, "helperMethod")) {
        this.helperMethod(
          `current${name}`,
          `is${name}SignedIn`,
          `${camelize(scope, "lower")}Session`,
        );
      }
    });
  }

  get warden(): WardenProxy {
    const warden = (this as Helpers & { request?: Request }).request!.env["warden"] as
      WardenProxy | undefined;
    if (warden == null) throw new MissingWarden();
    return warden;
  }

  isDeviseController(): boolean {
    return this instanceof (constGet(Object, "DeviseController") as abstract new () => object);
  }

  deviseParameterSanitizer(this: Host): unknown {
    return (this._deviseParameterSanitizer ??= new Devise.ParameterSanitizer!(
      this.resourceClass(),
      this.resourceName(),
      this.params,
    ));
  }

  allowParamsAuthenticationBang(this: Host): boolean {
    return (this.request.env["devise.allow_params_authentication"] = true);
  }

  signedInRootPath(this: Host, resourceOrScope: unknown): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const routerName = Devise.mappings[scope].routerName;

    const homePath = camelize(`${scope}_root_path`, "lower");

    const context = routerName ? rbFSend(this, routerName) : this;

    if (rbObjRespondTo(context, homePath)) {
      return rbFSend(context, homePath) as string;
    } else if (rbObjRespondTo(context, "rootPath")) {
      return (context as { rootPath(): string }).rootPath();
    } else if (rbObjRespondTo(this, "rootPath")) {
      return this.rootPath!();
    } else {
      return "/";
    }
  }

  async afterSignInPathFor(this: Host, resourceOrScope: unknown): Promise<string> {
    const stored = await this.storedLocationFor(resourceOrScope);
    return rtest(stored) ? (stored as string) : this.signedInRootPath(resourceOrScope);
  }

  afterSignOutPathFor(this: Host, resourceOrScope: unknown): string {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const routerName = Devise.mappings[scope].routerName;
    const context = routerName ? rbFSend(this, routerName) : this;
    return rbObjRespondTo(context, "rootPath")
      ? (context as { rootPath(): string }).rootPath()
      : "/";
  }

  async signInAndRedirect(
    this: Host,
    resourceOrScope: unknown,
    ...args: unknown[]
  ): Promise<number> {
    const options = extractOptionsBang(args);
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const resource = args.at(-1) ?? resourceOrScope;
    await this.signIn(scope, resource, options);
    return await this.redirectTo(await this.afterSignInPathFor(resource));
  }

  async signOutAndRedirect(this: Host, resourceOrScope: unknown): Promise<number> {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const redirectPath = this.afterSignOutPathFor(scope);
    await (Devise.signOutAllScopes ? this.signOut() : this.signOut(scope));
    return await this.redirectTo(redirectPath);
  }

  async handleUnverifiedRequest(this: Host): Promise<void> {
    await rbCallSuper(this, Helpers.prototype.handleUnverifiedRequest);
    this.request.env["devise.skip_storage"] = true;
    await this.signOutAllScopes(false);
  }

  requestFormat(this: Host): unknown {
    return (this._requestFormat ??= Tryable.try(this.request.format(), "ref"));
  }

  isNavigationalFormat(this: Host): boolean {
    return Devise.navigationalFormats.includes(this.requestFormat() as string);
  }

  isFlashingFormat(this: Host): boolean {
    return rbObjRespondTo(this.request, "flash") && this.isNavigationalFormat();
  }

  /** @internal */
  async expireDataAfterSignOutBang(this: Host): Promise<void> {
    for (const m of Object.values(Devise.mappings)) {
      rbObjIvarSet(this, `@current_${m.name}`, null);
    }
    await rbCallSuper(this, Helpers.prototype.expireDataAfterSignOutBang);
  }
}

extend(Helpers, Concern);
include(Helpers, SignInOut);
include(Helpers, StoreLocation);

Concern.included.call(Helpers, null, function (this: HelpersClass) {
  if (rbObjRespondTo(this, "helperMethod")) {
    this.helperMethod("warden", "isSignedIn", "isDeviseController");
  }
});

Object.defineProperty(Helpers, "ClassMethods", { value: ClassMethods });

Devise.Controllers.Helpers = Helpers;
Devise.MissingWarden = MissingWarden;
