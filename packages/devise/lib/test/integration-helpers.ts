import { include, included } from "@blazetrails/ruby-compat/include";
import { Warden, Helpers as WardenTestHelpers } from "@blazetrails/warden";
import { Devise } from "../namespaces.js";

interface Host {
  loginAs(user: unknown, opts?: Record<string, unknown>): void;
  logout(...scopes: string[]): void;
}

interface HostClass {
  setup(...callbacks: string[]): void;
  teardown(...callbacks: string[]): void;
}

export const IntegrationHelpers = {
  signIn(this: Host, resource: unknown, { scope = null }: { scope?: string | null } = {}): void {
    scope ??= Devise.Mapping!.findScopeBang(resource);

    this.loginAs(resource, { scope });
  },

  signOut(this: Host, resourceOrScope: unknown): void {
    const scope = Devise.Mapping!.findScopeBang(resourceOrScope);

    this.logout(scope);
  },

  /** @internal */
  setupIntegrationForDevise(): void {
    Warden.testModeBang!();
  },

  /** @internal */
  teardownIntegrationForDevise(): void {
    Warden.testResetBang!();
  },
};

Object.defineProperty(IntegrationHelpers, included, {
  value(base: HostClass) {
    include(base, WardenTestHelpers);

    base.setup(":setupIntegrationForDevise");
    base.teardown(":teardownIntegrationForDevise");
  },
});

Devise.Test.IntegrationHelpers = IntegrationHelpers;
