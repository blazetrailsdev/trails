import { AbstractController, ActionController, Mime } from "@blazetrails/actionpack";
import { I18n, constantize, isPresent, runLoadHooks } from "@blazetrails/activesupport";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import {
  TopLevel,
  rbInspect,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { ScopedViews } from "../../controllers/scoped-views.js";
import type { Mapping } from "../../mapping.js";
import { Devise } from "../../namespaces.js";

type Options = Record<string, unknown>;
type Format = { any(...args: unknown[]): unknown; all(block: () => unknown): unknown };

const ParentController = constantize(Devise.parentController) as typeof ActionController.Base;

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface DeviseController {
  warden: {
    authenticate(...args: unknown[]): Promise<unknown>;
    authenticateBang(...args: unknown[]): Promise<unknown>;
    isAuthenticate(...args: unknown[]): Promise<boolean>;
    isAuthenticated(scope?: unknown): Promise<boolean>;
    user(argument?: unknown): Promise<unknown>;
  };
  logger?: { debug(message: string): unknown };
  isNavigationalFormat(): boolean;
  isFlashingFormat(): boolean;
  afterSignInPathFor(resourceOrScope: unknown): Promise<string>;
  afterSignOutPathFor(resourceOrScope: unknown): string;
  signIn(resourceOrScope: unknown, ...args: unknown[]): Promise<unknown>;
  signOut(resourceOrScope?: unknown): Promise<boolean>;
  deviseParameterSanitizer(): { sanitize(action: string): unknown };
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class DeviseController extends ParentController {
  static {
    include(this, ScopedViews);

    if (rbObjRespondTo(this, "helperMethod")) {
      const helpers = [
        "resource",
        "scopeName",
        "resourceName",
        "signedInResource",
        "resourceClass",
        "resourceParams",
        "deviseMapping",
      ];
      this.helperMethod(...helpers);
    }

    this.prependBeforeAction(":assertIsDeviseResourceBang");
    this.responder = Devise.responder;
    if (Object.keys(this.mimesForRespondTo).length === 0) this.respondTo("html");
  }

  declare static isScopedViews: () => unknown;
  declare private _devisePrefixes?: string[];
  declare private _deviseMapping?: Mapping | null;
  declare private _navigationalFormats?: unknown[];
  declare private _minimumPasswordLength?: unknown;

  override _prefixes(): string[] {
    return (this._devisePrefixes ??=
      rtest((this.constructor as typeof DeviseController).isScopedViews()) &&
      this.request &&
      this.deviseMapping()
        ? [`${this.deviseMapping()!.scopedPath}/${this.controllerName}`, ...super._prefixes()]
        : super._prefixes());
  }

  /** @internal */
  static override internalMethods(): string[] {
    const methods = super.internalMethods();
    methods.push("_prefixes");
    return methods;
  }

  /** @internal */
  protected resource(): unknown {
    return rbObjIvarGet(this, `@${this.resourceName()}`);
  }

  /** @internal */
  protected resourceName(): string {
    return this.deviseMapping()!.name;
  }

  /** @internal */
  protected scopeName(): string {
    return this.resourceName();
  }

  /** @internal */
  protected resourceClass(): unknown {
    return this.deviseMapping()!.to;
  }

  /** @internal */
  protected signedInResource(): Promise<unknown> {
    return this.warden.authenticate({ scope: this.resourceName() });
  }

  /** @internal */
  protected deviseMapping(): Mapping | null {
    return (this._deviseMapping ??= (this.request.env["devise.mapping"] as Mapping) ?? null);
  }

  /** @internal */
  protected assertIsDeviseResourceBang(): void {
    if (!this.deviseMapping()) {
      this
        .unknownActionBang(`Could not find devise mapping for path ${rbInspect(this.request.fullpath)}.
This may happen for two reasons:

1) You forgot to wrap your route inside the scope block. For example:

  devise_scope :user do
    get "/some/route" => "some_devise_controller"
  end

2) You are testing a Devise controller bypassing the router.
   If so, you can explicitly tell Devise which mapping to use:

   @request.env["devise.mapping"] = Devise.mappings[:user]

`);
    }
  }

  /** @internal */
  protected navigationalFormats(): unknown[] {
    return (this._navigationalFormats ??= Devise.navigationalFormats.filter((format) =>
      Mime.EXTENSION_LOOKUP.get(format.startsWith(":") ? symbolToS(format) : format),
    ));
  }

  /** @internal */
  protected unknownActionBang(msg: string): never {
    if (this.logger) this.logger.debug(`[Devise] ${msg}`);
    throw new AbstractController.ActionNotFound(msg);
  }

  /** @internal */
  protected setResource(newResource: unknown): void {
    rbObjIvarSet(this, `@${this.resourceName()}`, newResource);
  }

  /** @internal */
  protected async requireNoAuthentication(): Promise<void> {
    this.assertIsDeviseResourceBang();
    if (!this.isNavigationalFormat()) return;
    const noInput = this.deviseMapping()!.noInputStrategies;

    let authenticated;
    if (isPresent(noInput)) {
      const args = [...noInput, { scope: this.resourceName() }];
      authenticated = await this.warden.isAuthenticate(...args);
    } else {
      authenticated = await this.warden.isAuthenticated(this.resourceName());
    }

    let resource;
    if (authenticated && rtest((resource = await this.warden.user(this.resourceName())))) {
      await this.setFlashMessage("alert", "already_authenticated", { scope: "devise.failure" });
      await this.redirectTo(await this.afterSignInPathFor(resource));
    }
  }

  /** @internal */
  protected async isSuccessfullySent(resource: {
    errors: { clear(): void; isEmpty(): boolean };
  }): Promise<boolean | undefined> {
    let notice;
    if (Devise.paranoid) {
      resource.errors.clear();
      notice = "send_paranoid_instructions";
    } else if (resource.errors.isEmpty()) {
      notice = "send_instructions";
    }

    if (notice) {
      await this.setFlashMessageBang("notice", notice);
      return true;
    }
  }

  /** @internal */
  protected async setFlashMessage(key: string, kind: string, options: Options = {}): Promise<void> {
    const message = this.findMessage(kind, options);
    const flash = await this.flash;
    if (rtest(options.now)) {
      if (isPresent(message)) flash.now.set(key, message);
    } else {
      if (isPresent(message)) flash.set(key, message);
    }
  }

  /** @internal */
  protected async setFlashMessageBang(
    key: string,
    kind: string,
    options: Options = {},
  ): Promise<void> {
    if (this.isFlashingFormat()) {
      await this.setFlashMessage(key, kind, options);
    }
  }

  /** @internal */
  protected setMinimumPasswordLength(): void {
    if ((this.deviseMapping() as unknown as { isValidatable(): boolean }).isValidatable()) {
      this._minimumPasswordLength = (
        this.resourceClass() as { passwordLength: { min(): unknown } }
      ).passwordLength.min();
    }
  }

  /** @internal */
  protected deviseI18nOptions(options: Options): Options {
    return options;
  }

  /** @internal */
  protected findMessage(kind: string, options: Options = {}): unknown {
    options.scope ??= this.translationScope();
    options.default = [`:${kind}`, ...rbFArray(options.default)];
    options.resourceName = this.resourceName();
    options = this.deviseI18nOptions(options);
    return I18n.t(`${options.resourceName}.${kind}`, options);
  }

  /** @internal */
  protected translationScope(): string {
    return `devise.${this.controllerName}`;
  }

  /** @internal */
  protected cleanUpPasswords(object: unknown): void {
    if (rbObjRespondTo(object, "cleanUpPasswords")) {
      (object as { cleanUpPasswords(): void }).cleanUpPasswords();
    }
  }

  /** @internal */
  protected respondWithNavigational(...args: unknown[]): Promise<unknown> {
    const block = rbBlockGivenP(args.at(-1)) ? (args.pop() as () => unknown) : undefined;
    return this.respondWith(...args, (format: Format) => {
      format.any(...this.navigationalFormats(), block);
    });
  }

  /** @internal */
  protected resourceParams(): unknown {
    return this.params.fetch(this.resourceName(), {});
  }

  static {
    runLoadHooks("devise_controller", this);
  }
}

constSet(TopLevel, "DeviseController", DeviseController);
