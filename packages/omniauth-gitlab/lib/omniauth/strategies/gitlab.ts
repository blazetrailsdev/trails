import { OmniAuth, Strategies } from "@blazetrails/omniauth";
import { OAuth2 } from "@blazetrails/omniauth-oauth2";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString, rtest } from "@blazetrails/ruby-compat/object";

type RawInfo = Record<string, unknown>;

export class GitLab extends OAuth2 {
  /** @internal */
  _rawInfo?: RawInfo | null;

  async rawInfo(): Promise<RawInfo> {
    return (this._rawInfo ??= (await (
      await this.accessToken!.get("api/v4/user")
    ).parsed()) as RawInfo);
  }

  override callbackUrl(): string {
    const redirectUrl = this.options.redirectUrl;
    return rtest(redirectUrl) ? (redirectUrl as string) : this.fullHost() + this.callbackPath();
  }
}

GitLab.option("clientOptions", { site: "https://gitlab.com" });

GitLab.option("redirectUrl");

GitLab.uid(async function () {
  return rbObjAsString(hashAref(await this.rawInfo(), "id"));
});

GitLab.info(async function () {
  const rawInfo = await this.rawInfo();
  return {
    name: hashAref(rawInfo, "name"),
    username: hashAref(rawInfo, "username"),
    email: hashAref(rawInfo, "email"),
    image: hashAref(rawInfo, "avatar_url"),
  };
});

GitLab.extra(async function () {
  return { rawInfo: await this.rawInfo() };
});

type GitLabStrategy = typeof GitLab;

declare module "@blazetrails/omniauth/omniauth.js" {
  namespace Strategies {
    let GitLab: GitLabStrategy;
  }
}

Strategies.GitLab = GitLab;

OmniAuth.config().addCamelization("gitlab", "GitLab");

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => GitLab, null, "OmniAuth::Strategies::GitLab"]]);
