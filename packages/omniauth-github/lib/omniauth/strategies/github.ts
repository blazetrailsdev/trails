import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import type { Options } from "@blazetrails/omniauth/strategy.js";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";

type Params = Record<string, unknown>;

export class GitHub extends OAuth2 {
  private _rawInfo?: Params;
  private _emails?: Params[];

  override async requestPhase(): Promise<unknown> {
    return await super.requestPhase();
  }

  override async authorizeParams(): Promise<Options> {
    const params = await super.authorizeParams();
    for (const v of ["scope", "client_options"]) {
      if (rtest(this.request().params[v])) {
        params.set(v, this.request().params[v]);
      }
    }
    return params;
  }

  async rawInfo(): Promise<Params> {
    this.accessToken!.options.mode = "header";
    return (this._rawInfo ??= (await this.accessToken!.get("user")).parsed() as Params);
  }

  async email(): Promise<unknown> {
    return this.isEmailAccessAllowed()
      ? await this.primaryEmail()
      : hashAref(await this.rawInfo(), "email");
  }

  scope(): unknown {
    return this.accessToken!.aref("scope");
  }

  async primaryEmail(): Promise<unknown> {
    const primary = (await this.emails()).find(
      (i) => rtest(hashAref(i, "primary")) && rtest(hashAref(i, "verified")),
    );
    return (primary && hashAref(primary, "email")) ?? null;
  }

  async emails(): Promise<Params[]> {
    if (!this.isEmailAccessAllowed()) return [];
    this.accessToken!.options.mode = "header";
    return (this._emails ??= (
      await this.accessToken!.get("user/emails", {
        headers: { Accept: "application/vnd.github.v3" },
      })
    ).parsed() as Params[]);
  }

  isEmailAccessAllowed(): boolean {
    if (!rtest(this.options.scope)) return false;
    const emailScopes = ["user", "user:email"];
    const scopes = (this.options.scope as string).split(",");
    return scopes.filter((scope) => emailScopes.includes(scope)).length > 0;
  }

  override callbackUrl(): string {
    return this.fullHost() + this.callbackPath();
  }
}

GitHub.option("clientOptions", {
  site: "https://api.github.com",
  authorizeUrl: "https://github.com/login/oauth/authorize",
  tokenUrl: "https://github.com/login/oauth/access_token",
});

GitHub.uid(async function () {
  return rbObjAsString(hashAref(await this.rawInfo(), "id"));
});

GitHub.info(async function () {
  return {
    nickname: hashAref(await this.rawInfo(), "login"),
    email: await this.email(),
    name: hashAref(await this.rawInfo(), "name"),
    image: hashAref(await this.rawInfo(), "avatar_url"),
    urls: {
      GitHub: hashAref(await this.rawInfo(), "html_url"),
      Blog: hashAref(await this.rawInfo(), "blog"),
    },
  };
});

GitHub.extra(async function () {
  return { rawInfo: await this.rawInfo(), allEmails: await this.emails(), scope: this.scope() };
});

type GitHubStrategy = typeof GitHub;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let GitHub: GitHubStrategy;
  }
}

Strategies.GitHub = GitHub;

OmniAuth.config().addCamelization("github", "GitHub");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GitHub, null, "OmniAuth::Strategies::GitHub"]]);
