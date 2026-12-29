# @blazetrails/rotp

[rotp](https://github.com/mdp/rotp) 6.4.0 for trails: generate and check one-time
passwords, time-based (TOTP, RFC 6238) and counter-based (HOTP, RFC 4226). It works
with Google Authenticator and other TOTP apps.

Every method of the library is synchronous. Only the command line tool's classes
are async.

## Compare `verify` with `null`

`verify` returns the time or counter that matched, or `null`. **A match can be `0`**,
which is false in JavaScript:

<!-- typecheck:setup
import { ROTP } from "@blazetrails/rotp";
declare const code: string;
declare const hotp: InstanceType<typeof ROTP.HOTP>;
declare function signIn(): void;
-->

```ts
if (hotp.verify(code, 0)) signIn(); // WRONG: refuses a correct code at counter 0
if (hotp.verify(code, 0) != null) signIn(); // right
```

The code must be a string. A number raises `ArgumentError`, because it has already
lost any leading zeros.

## Time-based codes

```ts
import { ROTP } from "@blazetrails/rotp";

const totp = new ROTP.TOTP("base32secret3232", { issuer: "My Service" });
totp.now(); // "250939"
totp.verify("250939"); // 1474590600, the start of the 30-second step
totp.verify("250939", { at: 1474590660 }); // null, a minute later
```

`at` and `after` take seconds, a `Time` or a `TimeWithZone`. As in Ruby, passing a
`Time` converts that object to UTC.

### Accept each code once

`verify` does not remember what it accepted. Save its result, and pass it back as
`after`:

<!-- typecheck:skip -->

```ts
const lastOtpAt = totp.verify(code, { after: user.last_otp_at });
if (lastOtpAt == null) return reject();
await user.updateBang({ last_otp_at: lastOtpAt });
```

Two requests that arrive together can both read the old `last_otp_at`. Lock the row
around the check and the save if that matters.

### Allow for clock drift

<!-- typecheck:setup
import { ROTP } from "@blazetrails/rotp";
declare const code: string;
declare const totp: InstanceType<typeof ROTP.TOTP>;
-->

```ts
totp.verify(code, { driftBehind: 15, driftAhead: 15 }); // seconds
```

## Counter-based codes

<!-- typecheck:setup
import { ROTP } from "@blazetrails/rotp";
declare const code: string;
-->

```ts
const hotp = new ROTP.HOTP("base32secretkey3232");
hotp.at(1401); // "140906"
hotp.verify("140906", 1401); // 1401
hotp.verify("140906", 1402); // null
hotp.verify("140906", 1400, { retries: 3 }); // 1401: tries counters 1400 to 1403
```

## Secrets and QR codes

<!-- typecheck:setup
import { ROTP } from "@blazetrails/rotp";
declare const code: string;
declare const totp: InstanceType<typeof ROTP.TOTP>;
-->

```ts
ROTP.Base32.random(); // a 160-bit secret, 32 characters

totp.provisioningUri("alice@google.com");
// "otpauth://totp/My%20Service:alice%40google.com?secret=base32secret3232&issuer=My%20Service"
```

`ROTP.Base32.decode` returns a `Uint8Array`, and `encode` takes one. To draw the URI
as a QR code, use `@blazetrails/rqrcode`. The URI contains the secret, so do not log it.

The URI leaves out values that match the defaults. Pass
`skipDefaultUriParams: false` to include them all, and `provisioningParams` to add
your own.

## Command line

```bash
rotp --secret p4ssword                       # a time-based code
rotp --hmac --secret p4ssword --counter 42   # a counter-based code: 629947
rotp --help
```
