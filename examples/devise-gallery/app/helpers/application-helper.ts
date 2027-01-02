import { Duration, seconds } from "@blazetrails/activesupport";
import { Devise } from "@blazetrails/devise";
import { OmniAuth } from "@blazetrails/omniauth";

const REPOSITORY = "https://github.com/blazetrailsdev/trails/blob/main";
const SOURCE = `${REPOSITORY}/examples/devise-gallery`;

export interface SignedInAccount {
  /** The account type, as `deviseFor` names it. */
  scope: string;
  email: string;
  signOutPath: string;
  /** The gallery page of this account type. */
  pagePath: string;
}

interface DeviseHelpers {
  destroySessionPath(scope: string): string;
  isSignedIn(scope: string): Promise<boolean>;
  signedInRootPath(scope: string): string;
  warden: { user(scope: string): Promise<unknown> };
}

export const ApplicationHelper = {
  /** A Devise setting: a length of time, a number of seconds, or nothing. */
  inWords(setting: Duration | number | boolean | null): string {
    const length = typeof setting === "number" ? seconds(setting) : setting;
    return length instanceof Duration ? length.inspect() : "never";
  },

  /** Links a file of this app, given from its root, to its source. */
  linkToSource(this: { linkTo(name: string, url: string): unknown }, path: string): unknown {
    return this.linkTo(path, `${SOURCE}/${path}`);
  },

  /** Links a package's README, or the heading in it that `anchor` names. */
  linkToReadme(
    this: { linkTo(name: string, url: string): unknown },
    text: string,
    name: string,
    anchor = "",
  ): unknown {
    return this.linkTo(text, `${REPOSITORY}/packages/${name}/README.md${anchor}`);
  },

  /** A provider's name as people write it, such as `GitHub`. */
  providerName(provider: string): string {
    return OmniAuth.Utils.camelize(provider);
  },

  /** Who is signed in, for each account type that has someone. */
  async signedInAccounts(this: DeviseHelpers): Promise<SignedInAccount[]> {
    const accounts: SignedInAccount[] = [];
    for (const scope of Object.keys(Devise.mappings)) {
      if (!(await this.isSignedIn(scope))) continue;
      const { email } = (await this.warden.user(scope)) as { email: string };
      const pagePath = this.signedInRootPath(scope);
      accounts.push({ scope, email, signOutPath: this.destroySessionPath(scope), pagePath });
    }
    return accounts;
  },
};
