import { Concern, dasherize, extend, humanize, I18n, underscore } from "@blazetrails/activesupport";
import { classModule, include, reopenable } from "@blazetrails/ruby-compat/include";
import { rbObjIvarSet, rbProcCall } from "@blazetrails/ruby-compat/object";
import type { Mailer } from "../app/mailers/devise/mailer.js";
import type { DeviseResource } from "../app/controllers/devise-controller.js";
import { ScopedViews } from "../controllers/scoped-views.js";
import { Mapping } from "../mapping.js";
import { Devise } from "../namespaces.js";

type Options = Record<string, unknown>;

interface Host {
  _deviseMapping?: Mapping;
  email: unknown;
  constructor: { isScopedViews(): unknown };
  defaultParams: Readonly<Options>;
  mail(headers: Options, block?: (format: unknown) => unknown): Promise<unknown>;
  _prefixes(): string[];
  scopeName: string;
  resource: { email: unknown };
  initializeFromRecord(record: object): void;
  deviseMapping(): Mapping;
  headersFor(action: string, opts: Options): Options;
  mailerSender(mapping: Mapping): unknown;
  templatePaths(): string[];
  subjectFor(key: string): unknown;
}

/** @noRailsEquivalent PERMANENT */
export interface MailerAssigns {
  controller: Mailer;
  scopeName: string;
  resource: DeviseResource & { [attribute: string]: unknown };
  email: string;
  token: string;
}

declare module "@blazetrails/actionview" {
  interface ViewAssigns {
    "devise/mailer": MailerAssigns;
  }
}

export class Helpers {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static readonly [reopenable] = true;

  /** @internal */
  declare scopeName: string;
  /** @internal */
  declare resource: { email: unknown };

  /** @internal */
  deviseMail(
    record: object,
    action: string,
    opts: Options = {},
    block?: (format: unknown) => unknown,
  ): Promise<unknown> {
    const self = this as unknown as Host;
    self.initializeFromRecord(record);
    return self.mail(self.headersFor(action, opts), block);
  }

  /** @internal */
  initializeFromRecord(this: Host, record: object): void {
    this.scopeName = Mapping.findScopeBang(record);
    this.resource = rbObjIvarSet(this, `@${this.deviseMapping().name}`, record) as {
      email: unknown;
    };
  }

  /** @internal */
  deviseMapping(this: Host): Mapping {
    return (this._deviseMapping ??= Devise.mappings[this.scopeName]);
  }

  /**
   * @internal
   * @inventedArm underscore — PERMANENT
   * @inventedArm dasherize — PERMANENT
   */
  headersFor(this: Host, action: string, opts: Options): Options {
    const headers: Options = {
      subject: this.subjectFor(action),
      to: this.resource.email,
      from: this.mailerSender(this.deviseMapping()),
      replyTo: this.mailerSender(this.deviseMapping()),
      templatePath: this.templatePaths(),
      templateName: dasherize(underscore(action)),
    };
    if (this.defaultParams.from != null && this.defaultParams.from !== false) delete headers.from;
    if (this.defaultParams.replyTo != null && this.defaultParams.replyTo !== false)
      delete headers.replyTo;

    Object.assign(headers, opts);

    this.email = headers.to;
    return headers;
  }

  /** @internal */
  mailerSender(this: Host, mapping: Mapping): unknown {
    if (typeof Devise.mailerSender === "function") {
      return rbProcCall(Devise.mailerSender, mapping.name);
    } else {
      return Devise.mailerSender;
    }
  }

  /**
   * @internal
   * @inventedArm dasherize — PERMANENT
   */
  templatePaths(this: Host): string[] {
    const templatePath = [...this._prefixes()];
    if (this.constructor.isScopedViews())
      templatePath.unshift(`${dasherize(this._deviseMapping!.scopedPath)}/mailer`);
    return templatePath;
  }

  /**
   * @internal
   * @inventedArm underscore — PERMANENT
   * @inventedArm dasherize — PERMANENT
   */
  subjectFor(this: Host, key: string): unknown {
    return I18n.t(`${this.deviseMapping().name}_subject`, {
      scope: ["devise", "mailer", dasherize(underscore(key))],
      default: [":subject", humanize(underscore(key))],
    });
  }
}

extend(Helpers, Concern);

Concern.included.call(Helpers, null, function (this: object) {
  include(this, ScopedViews);
});

Devise.Mailers.Helpers = Helpers;
