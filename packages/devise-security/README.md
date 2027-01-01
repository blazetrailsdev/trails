# @blazetrails/devise-security

[devise-security](https://github.com/devise-security/devise-security) 0.18.0 for trails: modules that make
[Devise](../devise) stricter.

| Module                 | What it does                                                                 |
| ---------------------- | ---------------------------------------------------------------------------- |
| `secureValidatable`    | Has rules on what a password contains. Takes the place of `validatable`      |
| `passwordExpirable`    | Asks for a new password after three months                                   |
| `passwordArchivable`   | Refuses a password the user had before                                       |
| `sessionLimitable`     | Ends the earlier session when the user signs in again                        |
| `expirable`            | Refuses a user who has not been active for 90 days                           |
| `securityQuestionable` | Asks a security question before it sends an unlock or a reset message        |
| `paranoidVerification` | Holds a signed-in user back until they enter a code that an admin gives them |

## Read this first

- **An expired password does not stop an OmniAuth sign-in by itself.** See
  [below](#omniauth-and-expired-passwords).
- **An expired password and a pending code hold back HTML pages only.** See
  [below](#json-requests-and-devises-own-pages).
- **Magic links switch the password rules off**, those of `secureValidatable` included. The README of
  [`@blazetrails/devise-passwordless`](../devise-passwordless/README.md#keep-password-rules) has the
  method that puts them back.
- **Security answers are stored in plain text.**

All four are how the gem works too.

## Set up

Devise has to be in place. Then:

```sh
trails generate devise-security:install
```

Add the modules you want to the model, and the columns they need to its table:

<!-- typecheck:setup
import { Base as ApplicationRecord } from "@blazetrails/activerecord";
import type {} from "@blazetrails/devise";
import type {} from "@blazetrails/devise-security";
-->

```ts
export class User extends ApplicationRecord {
  static {
    this.devise("databaseAuthenticatable", "secureValidatable", "passwordExpirable");
  }
}
```

The [strict account](https://github.com/blazetrailsdev/trails/tree/main/examples/devise-gallery#the-strict-account) of the Devise gallery has all
seven.

## OmniAuth and expired passwords

`passwordExpirable` notes an expired password when a user _authenticates_, and asks for a new one on the
next page. `signIn` in a callback does not count as that unless you say so. Pass the event, as
Devise's own examples do:

<!-- typecheck:setup
declare class User {
  static fromOmniauth(auth: unknown): Promise<User>;
}
-->

```ts
import { OmniauthCallbacksController as DeviseOmniauthCallbacksController } from "@blazetrails/devise/app/controllers/devise/omniauth-callbacks-controller.js";

export class OmniauthCallbacksController extends DeviseOmniauthCallbacksController {
  async github(): Promise<void> {
    const user = await User.fromOmniauth(this.request.env["omniauth.auth"]);
    await this.signInAndRedirect(user, { event: "authentication" });
  }
}
```

Without it, a user who signs in through a provider is never asked. The same goes for your own
`signIn(user)` anywhere else.

## JSON requests and Devise's own pages

The check for an expired password or a pending code runs before every action, but lets two kinds of
request through: those that Devise's own controllers answer, such as editing the account, and those for
anything but HTML. A user who is held back can therefore still use your API. Check there yourself:

<!-- typecheck:setup
import { ActionController } from "@blazetrails/actionpack";
declare class ApplicationController extends ActionController.Base {
  currentUser(): Promise<{
    isNeedChangePassword(): boolean;
    isNeedParanoidVerification(): boolean;
  } | null>;
}
-->

```ts
export class ApiController extends ApplicationController {
  static {
    this.beforeAction(":refuseHeldBackUser");
  }

  protected async refuseHeldBackUser(): Promise<void> {
    const user = await this.currentUser();
    if (user?.isNeedChangePassword() || user?.isNeedParanoidVerification()) {
      await this.head(":forbidden");
    }
  }
}
```

To hold back the page that edits the account too, add the same kind of check to your own
subclass of `Devise::RegistrationsController`.

`isIgnorePasswordExpire` and `isIgnoreParanoidVerificationCode` do the opposite: a controller that answers
true to one of them lets such a user through.
