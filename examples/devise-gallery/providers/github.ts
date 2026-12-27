import { Devise } from "@blazetrails/devise";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { env } from "@blazetrails/ruby-compat/process-adapter";

type Email = { email: string; primary: boolean; verified: boolean };

class GitHub extends OAuth2 {
  private account?: Record<string, unknown>;

  async rawInfo(): Promise<Record<string, unknown>> {
    this.account ??= (await this.fetchJson("/user")) as Record<string, unknown>;
    return this.account;
  }

  /** The address GitHub has verified, as the one on a public profile may be missing. */
  async primaryEmail(): Promise<string | null> {
    const emails = (await this.fetchJson("/user/emails")) as Email[];
    return emails.find(({ primary, verified }) => primary && verified)?.email ?? null;
  }

  /** Without the query, so that it matches the callback URL registered with GitHub. */
  callbackUrl(): string {
    return this.fullHost() + this.callbackPath();
  }

  private async fetchJson(path: string): Promise<unknown> {
    return (await this.accessToken!.get(path)).parsed();
  }
}

GitHub.option("name", "github");
GitHub.option("scope", "read:user user:email");
GitHub.option("clientOptions", {
  site: "https://api.github.com",
  authorizeUrl: "https://github.com/login/oauth/authorize",
  tokenUrl: "https://github.com/login/oauth/access_token",
});
GitHub.uid(async function () {
  return String((await this.rawInfo()).id);
});
GitHub.info(async function () {
  return { name: (await this.rawInfo()).name, email: await this.primaryEmail() };
});

Devise.setup((config) => {
  config.omniauth("github", env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET, {
    strategyClass: GitHub,
  });
});
