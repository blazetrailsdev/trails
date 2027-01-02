# @blazetrails/oauth2

The port of the `oauth2` gem 2.1.0 (`vendor/oauth2/v2.1.0/`), with the parts of
`snaky_hash` 2.0.9 and `auth-sanitizer` 0.2.7 it uses. RFC
`0413-omniauth-oauth2-gem-port` is the design.

## Use

```ts
import { OAuth2 } from "@blazetrails/oauth2";

const client = new OAuth2.Client("client_id", "client_secret", {
  site: "https://provider.example",
});

const url = client
  .authCode()
  .authorizeUrl({ redirect_uri: "https://app.example/callback", state: "…" });

const token = await client
  .authCode()
  .getToken("the code", { redirect_uri: "https://app.example/callback" });
const response = await token!.get("/api/me", { params: { fields: "name" } });
response.status();
await response.parsed();
```

The other grants are `client.password()`, `client.clientCredentials()`,
`client.implicit()` and `client.assertion()`. Every method that sends a request
returns a promise; the URL methods do not.

Options are camelCase (`authorizeUrl`, `tokenMethod: "post"`, `authScheme:
"basicAuth"`). Names that go on the wire are written as the protocol spells them
(`redirect_uri`, `code_verifier`).

## HTTP

Ruby's `oauth2` sends requests through Faraday. This package sends them with the
platform's `fetch`. To use something else, pass a function with the same shape
to the connection's `adapter`:

```ts
import { OAuth2 } from "@blazetrails/oauth2";

const client = new OAuth2.Client("id", "secret", { site: "https://provider.example" }, (b) => {
  b.request("urlEncoded");
  b.adapter(async (_url, _init) => ({
    status: 200,
    headers: [["content-type", "application/json"]],
    arrayBuffer: async () => new TextEncoder().encode('{"access_token":"t"}').buffer,
  }));
});
```

- `connectionOpts: { request: { timeout: 5 } }` sets a timeout in seconds. A
  timeout raises `OAuth2.TimeoutError`, and a failed connection
  `OAuth2.ConnectionError`.
- With `ssl`, a proxy, `request.openTimeout`, `request.readTimeout` or
  `request.writeTimeout`, the default adapter sends the request through
  ruby-compat's `Net::HTTP` instead of `fetch`:
  - `request.openTimeout` bounds the connect, TLS handshake included, and not the
    response. `request.readTimeout` bounds each read and `request.writeTimeout`
    each write. `request.timeout` is the value of each of the three that is not
    given; with `fetch` it bounds the whole request. Without any, each read and
    write may take 60 seconds.
  - `ssl` takes Faraday's options: `caFile`, `caPath`, `certStore`, `clientCert`,
    `clientKey`, `verify`, `verifyHostname`, `verifyMode`, `verifyDepth`,
    `version`, `minVersion`, `maxVersion` and `ciphers`. `clientCert` and
    `clientKey` are `OpenSSL` objects. `hostname`, `certificate` and `privateKey`
    are accepted and not used, as in Faraday's `net_http` adapter. Any other key
    raises `ArgumentError`.
  - `proxy` is the URL of an `http://` proxy, or `{ uri, user, password }`.
    Without it, the proxy `http_proxy` or `https_proxy` names for the request's
    URL is used, and `no_proxy` is honoured.
- A TLS certificate failure is not an `OAuth2.ConnectionError`: it is thrown as
  `fetch` reports it, or as `OpenSSL.SSL.SSLError`.
- `fetch` refuses a `GET` or `HEAD` request with a body.

A redirect to another origin raises `OAuth2.Error`. With
`allowCrossOriginRedirects: true` it is followed without the `Authorization`
header, body or params.

## Logging

`OAUTH_DEBUG=true` logs each request and response to the client's `logger`, with
tokens and secrets replaced:

```ts
import { OAuth2 } from "@blazetrails/oauth2";

OAuth2.configure((config) => {
  config.filteredLabel = "[REDACTED]";
});
```
