# @blazetrails/devise-two-factor

[devise-two-factor](https://github.com/devise-two-factor/devise-two-factor) 6.4.1 for
trails: Devise asks for a one-time code as well as a password. It works with Google
Authenticator and other TOTP apps, and with backup codes.

## Read this first

- **Never list `databaseAuthenticatable` with `twoFactorAuthenticatable`.** The
  password strategy then runs when the two-factor one refuses, and a password alone
  signs in. `twoFactorAuthenticatable` already includes what it needs from
  `databaseAuthenticatable`. The generator removes it when it is on the same
  line as `this.devise(`, and leaves it otherwise, so check the model.
- **Set `config.signInAfterResetPassword = false`** in `config/initializers/devise.ts`
  if you use `recoverable`. Otherwise a password reset signs the user in without a
  code. Any other way in that does not run these strategies, such as `omniauthable`,
  `rememberable` or your own `signIn(user)`, skips the code too.
- **With magic links on the same model, leave both strategies out of
  `config/initializers/devise.ts`.** The generator, like the gem's README, puts them
  first. They then see each magic link before its own strategy does, count it as a
  failed sign-in, and with `lockable` a user one or two failures short of the limit is
  locked by a link that is good. Devise's own order tries the magic link first, and
  still asks for a code after a password. A magic link itself never asks for one:
  [refuse it](../devise-passwordless/README.md#refuse-a-link-for-a-user-with-a-second-factor)
  for a user who has a second factor.
- **Await `rbCallSuper` in an override of `isValidForAuthentication`.** It returns a
  promise, which is always true. `super.isValidForAuthentication` does not exist, since
  the method comes from a module:

  ```ts
  import { rbCallSuper } from "@blazetrails/ruby-compat/include";

  async isValidForAuthentication(block?: () => unknown): Promise<unknown> {
    return (
      (await rbCallSuper(this, User.prototype.isValidForAuthentication, block)) &&
      this.isApproved()
    );
  }
  ```

- **`toJSON()` includes the decrypted `otp_secret`**, `consumed_timestep` and
  `otp_backup_codes`, as in Rails. Never render a whole user as JSON: name the
  attributes you want, as in `user.asJson({ only: ["id", "email"] })`.
- **Two sign-ins that arrive at the same moment can use one code twice.** The check
  and the save are two queries with no lock on the row, as in the gem.
- **Limit guessing.** Use `lockable`, limit the rate of sign-in requests with
  `@blazetrails/rack-attack`, and show one message for a wrong password and a wrong code.
- **Keep codes out of the log.** New trails apps filter every parameter and attribute
  whose name contains `otp` or `secret`. In an older app, add both to
  `config.filterParameters`.

## Set up

Devise and Active Record encryption have to be in place. `trails db:encryption:init`
prints a set of keys for your credentials. Then:

```sh
trails generate devise-two-factor User
trails db:migrate
```

The generator adds `otp_secret`, `consumed_timestep` and `otp_required_for_login`,
puts the strategy first in `config/initializers/devise.ts`, and edits the model.

Permit the code in your sign-in form. It is `otpAttempt`, not `otp_attempt`:

```ts
import { ActionController } from "@blazetrails/actionpack";

export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":configurePermittedParameters", { if: ":isDeviseController" });
  }

  protected configurePermittedParameters(): void {
    this.deviseParameterSanitizer().permit("signIn", { keys: ["otpAttempt"] });
  }
}
```

## Turn it on for a user

Save a secret, and show its URI as a QR code (`@blazetrails/rqrcode` draws one):

```ts
user.otp_secret = User.generateOtpSecret();
await user.saveBang();
const uri = user.otpProvisioningUri(user.email, { issuer: "My Service" });
```

Then ask for a code before you set `otp_required_for_login`, so nobody is locked out by a
secret they never scanned:

```ts
if (await user.validateAndConsumeOtpBang(code)) {
  user.otp_required_for_login = true;
  await user.saveBang();
}
```

That code is now used up: the first sign-in needs the next one. A user without
`otp_required_for_login` signs in with a password alone.

`validateAndConsumeOtpBang` accepts each code once. A wrong password with a valid code
uses the code up.

## Backup codes

Add the module to the model, a column for the hashes, and the strategy after the one
the generator wrote:

```ts
this.devise("twoFactorAuthenticatable", "twoFactorBackupable");
```

```ts
manager.defaultStrategies({ scope: "user" }).unshift("twoFactorAuthenticatable");
manager.defaultStrategies({ scope: "user" }).unshift("twoFactorBackupable");
```

On PostgreSQL the column is a string array:

```ts
await this.addColumn("users", "otp_backup_codes", "string", { array: true });
```

On SQLite, MySQL and MariaDB it is text, and the model serializes it:

```ts
await this.addColumn("users", "otp_backup_codes", "text");
```

```ts
this.serialize("otp_backup_codes", { type: Array, coder: JSON });
```

```ts
const codes = user.generateOtpBackupCodesBang(); // show these once
await user.saveBang();
```

New codes replace the old ones.

The user types a backup code in the same `otpAttempt` field.

**With `lockable`, each failed sign-in then counts twice**, once for each strategy, so
double `maximumAttempts`. A sign-in with a TOTP code also counts one failure on the way
before it resets the count, so a user one failure short of the limit is locked out by a
correct code.

## Options

Set these in `Devise.setup`, or pass them to `this.devise(...)`:

| Option                         | Default | Meaning                                          |
| ------------------------------ | ------- | ------------------------------------------------ |
| `otpSecretLength`              | `20`    | Bytes in a new secret                            |
| `otpAllowedDrift`              | `30`    | Seconds a code is accepted before and after      |
| `otpEncryptedAttributeOptions` | `{}`    | Passed to `encrypts("otp_secret", …)`            |
| `otpBackupCodeLength`          | `16`    | Bytes in a backup code, shown as twice the hex   |
| `otpNumberOfBackupCodes`       | `5`     | Backup codes made at a time                      |
| `otpSecretEncryptionKey`       | `null`  | Read only by your own `legacyOtpSecret` override |

## Coming from Rails

The columns and their contents are the same. With the same encryption keys and digest,
each side reads rows the other wrote.

## Test your own model

```ts
import {
  twoFactorAuthenticatable,
  twoFactorBackupable,
} from "@blazetrails/devise-two-factor/spec-helpers";

describe("User", () => {
  twoFactorAuthenticatable(() => new User());
  twoFactorBackupable(() => new User());
});
```

This needs `vitest`.
