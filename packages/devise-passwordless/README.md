# @blazetrails/devise-passwordless

[devise-passwordless](https://github.com/abevoelker/devise-passwordless) 1.1.0 for trails: users of
[Devise](../devise) sign in with a link sent by email. Such a link is called a magic link.

## Read this first

- **Magic links switch password rules off.** See [below](#keep-password-rules) if the model also has
  a password.
- **A magic link does not ask for a second factor.** See
  [below](#refuse-a-link-for-a-user-with-a-second-factor) if the model has one.
- **A link works until it expires**, after 20 minutes, and as often as it is opened.

All three are how the gem works too.

## Set up

Devise has to be in place. Then:

```sh
trails generate devise:passwordless:install
```

It adds the gem's settings to `config/initializers/devise.ts` and its words to
`config/locales/devise.en.ts`. Add the module to the model:

<!-- typecheck:setup
import { Base as ApplicationRecord } from "@blazetrails/activerecord";
import type {} from "@blazetrails/devise";
import type {} from "@blazetrails/devise-passwordless";
-->

```ts
export class User extends ApplicationRecord {
  static {
    this.devise("magicLinkAuthenticatable", "registerable", "rememberable", "validatable");
  }
}
```

And use the sessions controller that sends a link instead of asking for a password:

<!-- typecheck:setup
import type {} from "@blazetrails/devise";
import { Trails } from "@blazetrails/trailties";
-->

```ts
Trails.application!.routes().draw(function () {
  this.deviseFor("users", { controllers: { sessions: "devise/passwordless/sessions" } });
});
```

"Remember me" needs a `remember_token` column on a model with no password, since Devise otherwise
uses the password.

## Magic links next to a password

### Keep password rules

`magicLinkAuthenticatable` always defines `isPasswordRequired` as false. `validatable` and
`secureValidatable` check a password only when it is true, so a one-letter password is accepted, and so is
an invitation with no password at all. The gem does the same, although its README says that the
password validations still run.

Define it on the model, which then wins over every module:

<!-- typecheck:setup
import { Base } from "@blazetrails/activerecord";
declare class ApplicationRecord extends Base {
  password: string | null;
  passwordConfirmation: string | null;
  isAcceptingInvitation(): boolean;
}
-->

```ts
export class User extends ApplicationRecord {
  isPasswordRequired(): boolean {
    return (
      this.isNewRecord() ||
      this.password != null ||
      this.passwordConfirmation != null ||
      this.isAcceptingInvitation()
    );
  }
}
```

Leave the last line out without `@blazetrails/devise-invitable`, and the first if a user may sign up
with an email only.

### Refuse a link for a user with a second factor

Only signing in with a password asks for the code of `@blazetrails/devise-two-factor` or the key of
`@blazetrails/devise-webauthn`. A hook can refuse the link, in an initializer. This one is for users with
codes:

<!-- typecheck:setup
type User = { otp_required_for_login: boolean };
-->

```ts
import { MagicLinkAuthenticatable } from "@blazetrails/devise-passwordless/strategies/magic-link-authenticatable.js";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { Manager, type Proxy } from "@blazetrails/warden";

Manager.prependAfterSetUser(
  { except: "fetch", scope: "user" },
  async (user: User, warden: Proxy, { scope }: { scope: string }) => {
    if (!user.otp_required_for_login) return;
    if (!(warden.winningStrategies[scope] instanceof MagicLinkAuthenticatable)) return;
    await warden.logout(scope);
    kernelThrow("warden", { scope, message: ":second_factor_required" });
  },
);
```

**It lets a user who has only a key sign in by link.** If the model has
`webauthnTwoFactorAuthenticatable`, refuse those too: return early only when
`!user.otp_required_for_login && !(await user.webauthnCredentials.isAny())`.

Add the words as `devise.failure.second_factor_required`. Prepending matters: the hook then runs before
the one of `sessionLimitable`, which ends the user's other sessions. `warden.logout` also ends every
"Remember me" of the user. The [Devise gallery](https://github.com/blazetrailsdev/trails/tree/main/examples/devise-gallery) has a longer version,
which covers every way in and leaves "Remember me" alone.

### Leave the code strategies where Devise puts them

[devise-two-factor](../devise-two-factor/README.md#read-this-first) says why: a good magic link can
otherwise lock the account.
