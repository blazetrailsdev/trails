import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-openid-connect";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("openid_connect", {
    issuer: "https://accounts.example.com",
    discovery: true,
    clientSigningAlg: "RS256",
    pkce: true,
    scope: ["openid", "email", "profile"],
    clientOptions: {
      identifier: env.OIDC_CLIENT_ID,
      secret: env.OIDC_CLIENT_SECRET,
      redirectUri: "https://your-app.example/users/auth/openid_connect/callback",
    },
  });
});
