export interface PluginAttributes {
  /** The package's name under `@blazetrails/`. */
  name: string;
  /** One line on what the package adds, shown on the index. */
  adds: string;
  /** The title of the gallery page that covers it. Several packages can share one. */
  page: string;
  /** Where that page is. A plugin with no path is still to come. */
  path?: string;
  /**
   * Set for a page with setup code only, as a live demo would need an account with a provider.
   * `github` is the page at `/github-setup`, which shows `providers/github.ts` and has its words
   * in `app/views/provider-setups/_github.html.tse`.
   */
  setup?: string;
  /** The names in `providers/` of any more files the page shows. */
  more?: string[];
}

/** The plugins the gallery covers. A plugin's story adds its `path` along with its page. */
export class Plugin {
  readonly name: string;
  readonly adds: string;
  readonly page: string;
  readonly path: string | null;
  readonly setup: string | null;
  /** The files a setup page shows, from the app's root. */
  readonly files: string[];

  constructor({ name, adds, page, path, setup, more = [] }: PluginAttributes) {
    this.name = name;
    this.adds = adds;
    this.page = page;
    this.setup = setup ?? null;
    this.path = path ?? (setup == null ? null : `/${setup}-setup`);
    this.files = setup == null ? [] : [setup, ...more].map((file) => `providers/${file}.ts`);
  }

  isReady(): boolean {
    return this.path != null;
  }

  static all(): Plugin[] {
    return PLUGINS;
  }
}

const PLUGINS = [
  {
    name: "devise",
    adds: "Accounts: sign-up, sign-in, confirmation, password reset, locking and timeouts.",
    page: "Classic account",
    path: "/classic-account",
  },
  {
    name: "omniauth",
    adds: "Signing in through another service.",
    page: "Sign in with Developer",
    path: "/developer-sign-in",
  },
  {
    name: "omniauth-rails-csrf-protection",
    adds: "A CSRF check on the request that starts an OmniAuth sign-in.",
    page: "Sign in with Developer",
    path: "/developer-sign-in",
  },
  {
    name: "devise-passwordless",
    adds: "Signing in with an emailed link instead of a password.",
    page: "Magic link",
    path: "/magic-link",
  },
  {
    name: "devise-invitable",
    adds: "Inviting someone by email, who then chooses a password.",
    page: "Invitations",
    path: "/invitations",
  },
  {
    name: "devise-security",
    adds: "Password rules, expiry and history, one session at a time, account expiry, security questions and verification codes.",
    page: "Strict account",
    path: "/strict-account",
  },
  {
    name: "email-validator",
    adds: "The email format check that devise-security uses.",
    page: "Strict account",
    path: "/strict-account",
  },
  {
    name: "devise-i18n",
    adds: "Devise's pages, notices and emails in other languages.",
    page: "Language switcher",
    path: "/language",
  },
  {
    name: "omniauth-oauth2",
    adds: "A base for writing a strategy for any OAuth 2 provider.",
    page: "OAuth 2 setup",
    setup: "oauth2",
  },
  {
    name: "omniauth-openid",
    adds: "Signing in with an OpenID 2.0 provider, such as Steam.",
    page: "OpenID 2.0 setup",
    setup: "openid",
  },
  {
    name: "omniauth-openid-connect",
    adds: "Signing in with any OpenID Connect provider, such as Okta or Keycloak.",
    page: "OpenID Connect setup",
    setup: "openid-connect",
  },
  {
    name: "omniauth-auth0",
    adds: "Signing in with Auth0.",
    page: "Auth0 setup",
    setup: "auth0",
  },
  {
    name: "omniauth-entra-id",
    adds: "Signing in with a Microsoft Entra ID work or school account.",
    page: "Microsoft Entra ID setup",
    setup: "entra-id",
  },
  {
    name: "omniauth-facebook",
    adds: "Signing in with Facebook.",
    page: "Facebook setup",
    setup: "facebook",
  },
  {
    name: "omniauth-github",
    adds: "Signing in with GitHub.",
    page: "GitHub setup",
    setup: "github",
  },
  {
    name: "omniauth-gitlab",
    adds: "Signing in with GitLab, on gitlab.com or your own server.",
    page: "GitLab setup",
    setup: "gitlab",
  },
  {
    name: "omniauth-google-oauth2",
    adds: "Signing in with Google.",
    page: "Google setup",
    setup: "google-oauth2",
  },
  {
    name: "omniauth-saml",
    adds: "Signing in with a company's SAML 2.0 identity provider.",
    page: "SAML setup",
    setup: "saml",
    more: ["saml-callbacks-controller", "saml-sessions-controller"],
  },
  {
    name: "devise-two-factor",
    adds: "A second step at sign-in: a code from an authenticator app.",
    page: "Two-factor account",
    path: "/two-factor",
  },
  {
    name: "devise-webauthn",
    adds: "Signing in with a passkey instead of a password.",
    page: "Passkeys",
    path: "/passkeys",
  },
  {
    name: "webauthn",
    adds: "The challenges and signature checks that devise-webauthn is built on.",
    page: "Passkeys",
    path: "/passkeys",
  },
].map((attributes: PluginAttributes) => new Plugin(attributes));
