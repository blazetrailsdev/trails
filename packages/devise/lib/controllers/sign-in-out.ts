import { rtest } from "@blazetrails/ruby-compat/object";
import { camelize, extractOptionsBang } from "@blazetrails/activesupport";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import type { Proxy as WardenProxy } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";

type Options = Record<string, unknown>;

interface Host {
  warden: WardenProxy;
  session: { keys(): Promise<string[]>; delete(key: string): Promise<unknown> };
  signOutAllScopes(lock?: boolean): Promise<boolean>;
  expireDataAfterSignInBang(): Promise<void>;
  expireDataAfterSignOutBang(): Promise<void>;
}

async function expireDataAfterSignInBang(this: Host): Promise<void> {
  for (const k of (await this.session.keys()).filter((key) => /^devise\./.test(key))) {
    await this.session.delete(k);
  }
}

export const SignInOut = {
  async isSignedIn(this: Host, scope: string | null = null): Promise<boolean> {
    for (const _scope of [scope ?? Object.keys(Devise.mappings)].flat()) {
      if (await this.warden.isAuthenticate({ scope: _scope })) return true;
    }
    return false;
  },

  async signIn(this: Host, resourceOrScope: unknown, ...args: unknown[]): Promise<unknown> {
    const options: Options = extractOptionsBang(args);
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const resource = args.at(-1) ?? resourceOrScope;

    await this.expireDataAfterSignInBang();

    if (rbEqual(await this.warden.user(scope), resource) && !rtest(hashDelete(options, "force"))) {
      return true;
    } else {
      return await this.warden.setUser(resource, Object.assign(options, { scope }));
    }
  },

  async bypassSignIn(
    this: Host,
    resource: unknown,
    { scope = null }: { scope?: string | null } = {},
  ): Promise<unknown> {
    scope ??= Devise.Mapping!.findScopeBang(resource);
    await this.expireDataAfterSignInBang();
    return await this.warden.sessionSerializer().store(resource, scope);
  },

  async signOut(this: Host, resourceOrScope: unknown = null): Promise<boolean> {
    if (!rtest(resourceOrScope)) return await this.signOutAllScopes();
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);
    const user = await this.warden.user({ scope, runCallbacks: false });
    await this.warden.logout(scope);
    this.warden.clearStrategiesCacheBang({ scope });
    (this as unknown as Options)[`_current${camelize(scope)}`] = null;
    return rtest(user);
  },

  async signOutAllScopes(this: Host, lock = true): Promise<boolean> {
    const users = [];
    for (const s of Object.keys(Devise.mappings)) {
      users.push(await this.warden.user({ scope: s, runCallbacks: false }));
    }

    await this.warden.logout();
    await this.expireDataAfterSignOutBang();
    this.warden.clearStrategiesCacheBang();
    if (lock) this.warden.lockBang();

    return users.some((user) => rtest(user));
  },

  /** @internal */
  expireDataAfterSignInBang,

  /** @internal */
  expireDataAfterSignOutBang: expireDataAfterSignInBang,
};

Devise.Controllers.SignInOut = SignInOut;
