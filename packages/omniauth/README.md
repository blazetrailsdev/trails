# @blazetrails/omniauth

The port of the `omniauth` gem 2.4.2 (`vendor/omniauth/v2.4.2/`): the
`OmniAuth::Builder` Rack middleware, `OmniAuth::Strategy` and its modules,
`AuthHash`, `Form`, `FailureEndpoint`, `AuthenticityTokenProtection`, the
`Developer` strategy and `OmniAuth::Test`. RFC `0376-omniauth-gem-port` is the
design.

## Use

Mount the builder as middleware and name each provider, as
`config/initializers/omniauth.rb` does in a Rails app:

```ts
import { Builder } from "@blazetrails/omniauth";
import { Trails } from "@blazetrails/trailties";

Trails.application!.config.middleware.use(Builder, {}, (builder: Builder) => {
  builder.provider("developer");
});
```

A `POST /auth/:provider` starts the request phase; the callback phase sets
`env["omniauth.auth"]` to an `OmniAuth::AuthHash` and calls your app at
`/auth/:provider/callback`. A failure redirects to `/auth/failure`, except in the
environments `failureRaiseOutEnvironments` names (`["development"]` by default),
where `FailureEndpoint` raises the error instead.

To check the authenticity token with Rails' own `RequestForgeryProtection`
in place of rack-protection's, load
`@blazetrails/omniauth-rails-csrf-protection`.

## Writing a strategy

A strategy is a class that includes `OmniAuth.Strategy` with `include()` from
`@blazetrails/activesupport` and declares its options with `option` and
`args`. `include()` does not run `Strategy#initialize` (`strategy.rb:50-68`):
the class's constructor carries that body itself, setting `app`, `env` and
`options`, as `lib/strategies/developer.ts` does. `uid`, `info`, `credentials`
and `extra` are class-level calls taking a function, as Ruby's take a block:
`klass.uid(function () { ... })`.

## Differences from the gem

- Option keys and method names are camelCase: `:origin_param` is
  `originParam`, `request_phase` is `requestPhase`.
- `Hashie::Mash` comes from `@blazetrails/hashie`.
- `OmniAuth::Test` (`PhonySession`, `StrategyMacros`, `StrategyTestCase`) is
  imported from `@blazetrails/omniauth/test.js`, for Vitest.
