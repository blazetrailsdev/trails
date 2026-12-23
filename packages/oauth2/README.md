# @blazetrails/oauth2

The port of the `oauth2` gem 2.1.0 (`vendor/oauth2/v2.1.0/`), with the parts of
`snaky_hash` 2.0.9 and `auth-sanitizer` 0.2.7 it uses. The port is in progress
(RFC 0413): the configuration, `OAuth2.Error`, `OAuth2.FilteredAttributes`,
`OAuth2.AUTH_SANITIZER` with its `SanitizedLogger`, and the `SnakyHash` classes
are here; the client is not yet.

```ts
import { OAuth2 } from "@blazetrails/oauth2";

OAuth2.configure((config) => {
  config.filteredLabel = "[REDACTED]";
});
```
