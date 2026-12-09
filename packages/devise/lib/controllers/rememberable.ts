import { slice } from "@blazetrails/ruby-compat/hash";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import { Devise } from "../namespaces.js";

type Options = Record<string, unknown>;

interface Resource {
  constructor: unknown;
  rememberMe?: unknown;
  isRememberMe(token: unknown, generatedAt: unknown): unknown;
  rememberMeBang(): Promise<unknown>;
  forgetMeBang(): Promise<unknown>;
  rememberableOptions(): Options;
  rememberExpiresAt(): unknown;
}

interface SignedJar {
  get(name: string): unknown;
  set(name: string, options: unknown): unknown;
}

interface Host {
  request: { env: Record<string, unknown> };
  cookies(): { signed: SignedJar; delete(name: string, options?: Options): unknown };
  forgetCookieValues(resource: Resource): Options;
  rememberCookieValues(resource: Resource): Options;
  rememberKey(resource: Resource, scope: string): string;
}

export class Rememberable {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static cookieValues(): Options {
    return slice(Trails.configuration!.sessionOptions, "path", "domain", "secure");
  }

  isRememberMeIsActive(this: Host, resource: Resource): unknown {
    if (!rbObjRespondTo(resource, "rememberMe")) return false;

    const scope = Devise.Mapping!.findScopeBang(resource);
    const [, token, generatedAt] = (this.cookies().signed.get(this.rememberKey(resource, scope)) ??
      []) as unknown[];
    return resource.isRememberMe(token, generatedAt);
  }

  async rememberMe(this: Host, resource: Resource): Promise<unknown> {
    if (rtest(this.request.env["devise.skip_storage"])) return null;
    const scope = Devise.Mapping!.findScopeBang(resource);
    await resource.rememberMeBang();
    return this.cookies().signed.set(
      this.rememberKey(resource, scope),
      this.rememberCookieValues(resource),
    );
  }

  async forgetMe(this: Host, resource: Resource): Promise<unknown> {
    const scope = Devise.Mapping!.findScopeBang(resource);
    await resource.forgetMeBang();
    return this.cookies().delete(
      this.rememberKey(resource, scope),
      this.forgetCookieValues(resource),
    );
  }

  /** @internal */
  forgetCookieValues(resource: Resource): Options {
    return Object.assign(Rememberable.cookieValues(), resource.rememberableOptions());
  }

  /** @internal */
  rememberCookieValues(this: Host, resource: Resource): Options {
    const options: Options = { httponly: true };
    Object.assign(options, this.forgetCookieValues(resource));
    return Object.assign(options, {
      value: (
        resource.constructor as { serializeIntoCookie(record: Resource): unknown }
      ).serializeIntoCookie(resource),
      expires: resource.rememberExpiresAt(),
    });
  }

  /** @internal */
  rememberKey(resource: Resource, scope: string): string {
    const options = resource.rememberableOptions();
    return Object.hasOwn(options, "key") ? (options.key as string) : `remember_${scope}_token`;
  }
}

Devise.Controllers.Rememberable = Rememberable;
