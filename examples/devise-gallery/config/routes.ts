import { Trails } from "@blazetrails/trailties";
import { everythingProviders } from "./everything-providers.ts";

Trails.application.routes().draw(function () {
  this.root("plugins#index");

  this.deviseFor("users", {
    controllers: { omniauthCallbacks: "users/omniauth_callbacks", unlocks: "users/unlocks" },
  });
  this.get("classic-account", { to: "classic_account#show", as: "user_root" });
  this.get("developer-sign-in", { to: "developer_sign_in#show", as: "developer_sign_in" });

  this.deviseFor("members", {
    controllers: { sessions: "devise/passwordless/sessions" },
    skip: "registrations",
  });
  this.deviseScope("member", () => {
    this.get("members/sign-up", { to: "members/registrations#new", as: "new_member_registration" });
    this.post("members", { to: "members/registrations#create", as: "member_registration" });
  });
  this.get("magic-link", { to: "magic_link#show", as: "member_root" });

  this.deviseFor("teammates", { controllers: { invitations: "teammates/invitations" } });
  this.get("invitations", { to: "invitations#index", as: "teammate_root" });
  this.post("invitations/:id/resend", { to: "invitations#resend", as: "resend_invitation" });

  this.deviseFor("two_factor_users", {
    path: "two-factor-users",
    controllers: { sessions: "two_factor_users/sessions", unlocks: "users/unlocks" },
  });
  this.get("two-factor", { to: "two_factor#show", as: "two_factor_user_root" });
  this.resource("two_factor", {
    path: "two-factor",
    controller: "two_factor",
    only: ["create", "update", "destroy"],
  });

  this.deviseFor("passkey_users", {
    path: "passkey-users",
    controllers: {
      passkeys: "passkey_users/passkeys",
      secondFactorWebauthnCredentials: "passkey_users/second_factor_webauthn_credentials",
    },
  });
  this.get("passkeys", { to: "passkeys#show", as: "passkey_user_root" });

  this.deviseFor("everythings", {
    skip: "omniauthCallbacks",
    controllers: {
      omniauthCallbacks: "everythings/omniauth_callbacks",
      passkeys: "everythings/passkeys",
      unlocks: "everythings/unlocks",
    },
  });
  this.deviseScope("everything", () => {
    for (const provider of everythingProviders()) {
      const path = `everythings/auth/${provider}`;
      const controller = "everythings/omniauth_callbacks";
      this.match(path, {
        to: `${controller}#passthru`,
        as: `everything_${provider}_omniauth_authorize`,
        via: ["post"],
      });
      this.match(`${path}/callback`, {
        to: `${controller}#${provider}`,
        as: `everything_${provider}_omniauth_callback`,
        via: ["get", "post"],
      });
    }
  });
  this.get("everything-account", { to: "everything_account#show", as: "everything_root" });
  this.namespace("everythings", function () {
    this.resources("identities", { only: ["new", "create", "destroy"] });
    this.resource("provider_sign_up", { path: "provider-sign-up", only: ["new", "create"] });
    this.resource("password_message", { path: "password-message", only: ["create"] });
  });

  this.deviseFor("admins");
  this.get("strict-account", { to: "strict_account#show", as: "admin_root" });

  this.resource("locale", { path: "language", only: ["show", "update"] });

  this.get("letter-opener", { to: "letter_opener#show", as: "letter_opener" });
  this.get(":id-setup", { to: "provider_setups#show", as: "provider_setup" });

  if (!Trails.env.isProduction()) {
    this.namespace("demo", function () {
      this.resource("message", { only: ["create"] });
      this.resource("idle_session", { path: "idle-session", only: ["create"] });
      this.resource("expired_lock", { path: "expired-lock", only: ["create"] });
      this.resource("expired_magic_link", { path: "expired-magic-link", only: ["create"] });
      this.resource("aged_invitation", { path: "aged-invitation", only: ["create"] });
      this.resource("authenticator_code", { path: "authenticator-code", only: ["create"] });
      this.resource("seeded_teammate", { path: "seeded-teammate", only: ["create"] });
      this.resource("expired_password", { path: "expired-password", only: ["create"] });
      this.resource("other_device", { path: "other-device", only: ["create"] });
      this.resource("expired_account", { path: "expired-account", only: ["create"] });
      this.resource("verification_code", { path: "verification-code", only: ["create"] });
      this.resource("seeded_admin", { path: "seeded-admin", only: ["create"] });
    });
  }

  this.get("up", { to: "trails/health#show", as: "trails_health_check" });
});
