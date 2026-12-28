import { Devise } from "@blazetrails/devise";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { env } from "@blazetrails/ruby-compat/process-adapter";

type Account = { id: string; username: string; email?: string | null; verified?: boolean };

class Discord extends OAuth2 {
  private account?: Account;

  async rawInfo(): Promise<Account> {
    this.account ??= (await this.accessToken!.get("/api/users/@me")).parsed() as Account;
    return this.account;
  }

  /** Without the query, so that it matches the redirect registered with Discord. */
  callbackUrl(): string {
    return this.fullHost() + this.callbackPath();
  }
}

Discord.option("name", "discord");
Discord.option("scope", "identify email");
Discord.option("clientOptions", {
  site: "https://discord.com",
  authorizeUrl: "/oauth2/authorize",
  tokenUrl: "/api/oauth2/token",
});
Discord.uid(async function () {
  return (await this.rawInfo()).id;
});
Discord.info(async function () {
  const { username, email, verified } = await this.rawInfo();
  return { name: username, email: verified ? email : null };
});

Devise.setup((config) => {
  config.omniauth("discord", env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET, {
    strategyClass: Discord,
  });
});
