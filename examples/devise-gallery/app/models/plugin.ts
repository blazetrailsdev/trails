export interface PluginAttributes {
  /** The package's name under `@blazetrails/`. */
  name: string;
  /** One line on what the package adds, shown on the index. */
  adds: string;
  /** The title of the gallery page that covers it. Several packages can share one. */
  page: string;
  /** Where that page is. A plugin with no path is still to come. */
  path?: string;
  /** Set for a page with setup code only, as a live demo would need an account with a provider. */
  needsProvider?: boolean;
}

/** The plugins the gallery covers. A plugin's story adds its `path` along with its page. */
export class Plugin {
  readonly name: string;
  readonly adds: string;
  readonly page: string;
  readonly path: string | null;
  readonly needsProvider: boolean;

  constructor({ name, adds, page, path, needsProvider }: PluginAttributes) {
    this.name = name;
    this.adds = adds;
    this.page = page;
    this.path = path ?? null;
    this.needsProvider = needsProvider ?? false;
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
    name: "rails-email-validator",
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
    path: "/oauth2-setup",
    needsProvider: true,
  },
  {
    name: "omniauth-openid",
    adds: "Signing in with an OpenID provider.",
    page: "OpenID setup",
    path: "/openid-setup",
    needsProvider: true,
  },
  {
    name: "devise-two-factor",
    adds: "A second step at sign-in: a code from an authenticator app.",
    page: "Two-factor account",
    path: "/two-factor",
  },
].map((attributes: PluginAttributes) => new Plugin(attributes));
