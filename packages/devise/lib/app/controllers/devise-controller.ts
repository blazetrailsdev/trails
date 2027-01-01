import { AbstractController, ActionController, Mime } from "@blazetrails/actionpack";
import type { Base } from "@blazetrails/activerecord";
import { I18n, constantize, dasherize, isPresent, runLoadHooks } from "@blazetrails/activesupport";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { block as rbBlock, rbBlockGivenP } from "@blazetrails/ruby-compat/hash";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import {
  TopLevel,
  rbInspect,
  rbIvarGet,
  rbIvarSet,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjRespondTo,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { constGet, rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { ScopedViews } from "../../controllers/scoped-views.js";
import { DeviseHelper } from "../helpers/devise-helper.js";
import type { Mapping } from "../../mapping.js";
import type { ConfirmableRecord } from "../../models/confirmable.js";
import type { LockableClass } from "../../models/lockable.js";
import type { OmniauthableClass } from "../../models/omniauthable.js";
import { Devise } from "../../namespaces.js";

type Options = Record<string, unknown>;
type Format = { any(...args: unknown[]): unknown; all(block: () => unknown): unknown };

let parent: object = Object;
for (const name of Devise.parentController.split("::")) {
  if (name === "") continue;
  await rbAutoloadLoad(parent, name);
  parent = constGet(parent, name) as object;
}

export class DeviseController extends (constantize(
  Devise.parentController,
) as typeof ActionController.Base) {
  static {
    include(this, ScopedViews);

    if (rbObjRespondTo(this, "helper")) {
      this.helper(DeviseHelper);
    }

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

    this.prototype.scopeName = this.prototype.resourceName;

    this.prependBeforeAction(":assertIsDeviseResourceBang");
    this.responder = Devise.responder;
    if (Object.keys(this.mimesForRespondTo).length === 0) this.respondTo("html");
  }

  declare static isScopedViews: () => unknown;
  /** @internal */
  declare protected scopeName: () => string;
  declare private _deviseMapping?: Mapping | null;
  declare private _navigationalFormats?: unknown[];

  /** @inventedArm dasherize — PERMANENT */
  override _prefixes(): string[] {
    let prefixes = rbIvarGet(this, "_prefixes") as string[] | null;
    prefixes ??= rbIvarSet(
      this,
      "_prefixes",
      rtest((this.constructor as typeof DeviseController).isScopedViews()) &&
        this.request &&
        this.deviseMapping()
        ? [
            dasherize(`${this.deviseMapping()!.scopedPath}/${this.controllerName()}`),
            ...super._prefixes(),
          ]
        : super._prefixes(),
    ) as string[];
    return prefixes;
  }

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
    const logger = (this as { logger?: { debug(message: string): unknown } }).logger;
    if (logger) logger.debug(`[Devise] ${msg}`);
    throw new AbstractController.ActionNotFound(msg);
  }

  /**
   * @internal
   * @returnsUnknown PERMANENT
   */
  protected setResource(newResource: unknown): unknown {
    return rbObjIvarSet(this, `@${this.resourceName()}`, newResource);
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
    if (this.deviseMapping()!.isValidatable()) {
      rbObjIvarSet(
        this,
        "@minimum_password_length",
        (this.resourceClass() as { passwordLength: { min(): unknown } }).passwordLength.min(),
      );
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
    return `devise.${this.controllerName()}`;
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
    return this.respondWith(
      ...args,
      rbBlock((format: Format) => {
        if (block) format.any(...this.navigationalFormats(), block);
        else format.any(...this.navigationalFormats());
      }),
    );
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

/** @noRailsEquivalent PERMANENT */
export interface DeviseResource
  extends Omit<Base, "constructor">, Pick<ConfirmableRecord, "unconfirmed_email"> {
  constructor: typeof Base;
  email: string;
  isPendingReconfirmation(): boolean;
}

/** @noRailsEquivalent PERMANENT */
export interface DeviseAssigns {
  controllerName(): string;
  resource(): DeviseResource;
  scopeName: DeviseController["scopeName"];
  resourceName: DeviseController["resourceName"];
  signedInResource: DeviseController["signedInResource"];
  resourceClass(): LockableClass & OmniauthableClass;
  resourceParams: DeviseController["resourceParams"];
  deviseMapping(): Mapping;
  minimumPasswordLength?: number | null;
}

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    devise: DeviseAssigns;
    "devise/confirmations": DeviseAssigns;
    "devise/passwords": DeviseAssigns;
    "devise/registrations": DeviseAssigns;
    "devise/sessions": DeviseAssigns;
    "devise/shared": DeviseAssigns;
    "devise/unlocks": DeviseAssigns;
  }
}
