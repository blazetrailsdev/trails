import { isPresent } from "@blazetrails/activesupport";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Strategies } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";
import { Authenticatable } from "./authenticatable.js";

interface Resource {
  isValidForAuthentication(block?: () => unknown): unknown;
  unauthenticatedMessage(): unknown;
  extendRememberPeriod?(): unknown;
  afterRemembered(): unknown;
}

interface RememberableModel {
  rememberableOptions: Record<string, unknown>;
  serializeFromCookie(...args: unknown[]): Promise<Resource | null>;
}

export class Rememberable extends Authenticatable {
  /** @internal */
  private _rememberCookie?: unknown[] | null;

  override isValid(): boolean {
    this._rememberCookie = null;
    return isPresent(this.rememberCookie());
  }

  async authenticateBang(): Promise<void> {
    const resource = await (this.mapping().to as unknown as RememberableModel).serializeFromCookie(
      ...this.rememberCookie()!,
    );

    if (!rtest(resource)) {
      this.cookies().delete(this.rememberKey());
      return this.pass();
    }

    if (await this.validate(resource)) {
      if (this.isExtendRememberMe(resource)) this.rememberMe(resource);
      await resource.afterRemembered();
      this.successBang(resource);
    }
  }

  override isCleanUpCsrf(): boolean {
    return false;
  }

  /** @internal */
  protected isExtendRememberMe(resource: Resource): boolean {
    return (
      rbObjRespondTo(resource, "extendRememberPeriod") && rtest(resource.extendRememberPeriod!())
    );
  }

  /** @internal */
  protected override isRememberMe(): boolean {
    return true;
  }

  /** @internal */
  protected rememberKey(): string {
    const options = (this.mapping().to as unknown as RememberableModel).rememberableOptions;
    return Object.hasOwn(options, "key") ? (options.key as string) : `remember_${this.scope}_token`;
  }

  /** @internal */
  protected rememberCookie(): unknown[] | null {
    return (this._rememberCookie ??= this.cookies().signed.get(this.rememberKey()) as
      | unknown[]
      | null);
  }
}

Devise.Strategies.Rememberable = Rememberable;

Strategies.add("rememberable", Rememberable);
