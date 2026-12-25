import { Devise } from "@blazetrails/devise";

const SOURCE = "https://github.com/blazetrailsdev/trails/blob/main/examples/devise-gallery";

export interface SignedInAccount {
  /** The account type, as `deviseFor` names it. */
  scope: string;
  email: string;
  signOutPath: string;
  signOutVia: string;
}

/** What Devise adds to a view that `signedInAccounts` uses. */
interface DeviseHelpers {
  destroySessionPath(scope: string): string;
  isSignedIn(scope: string): Promise<boolean>;
  warden: { user(scope: string): Promise<unknown> };
}

export const ApplicationHelper = {
  /** Links a file of this app, given from its root, to its source. */
  linkToSource(this: { linkTo(name: string, url: string): unknown }, path: string): unknown {
    return this.linkTo(path, `${SOURCE}/${path}`);
  },

  /** Who is signed in, for each account type that has someone. */
  async signedInAccounts(this: DeviseHelpers): Promise<SignedInAccount[]> {
    const accounts: SignedInAccount[] = [];
    for (const [scope, mapping] of Object.entries(Devise.mappings)) {
      if (!(await this.isSignedIn(scope))) continue;
      const { email } = (await this.warden.user(scope)) as { email: string };
      accounts.push({
        scope,
        email,
        signOutPath: this.destroySessionPath(scope),
        signOutVia: String(mapping.signOutVia),
      });
    }
    return accounts;
  },
};
