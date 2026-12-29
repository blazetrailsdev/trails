/**
 * Packages a starter shows code for but never runs, so `PACKAGE_NAMES` does not list them. The
 * editor has their types, and the smoke test opens the gallery's page for each `devise` one.
 */
export const DECLARED_ONLY: Readonly<Record<string, readonly string[]>> = {
  chat: ["@blazetrails/activesupport/cache/redis-cache-store"],
  devise: [
    "@blazetrails/omniauth-auth0",
    "@blazetrails/omniauth-entra-id",
    "@blazetrails/omniauth-facebook",
    "@blazetrails/omniauth-github",
    "@blazetrails/omniauth-gitlab",
    "@blazetrails/omniauth-google-oauth2",
    "@blazetrails/omniauth-oauth2",
    "@blazetrails/omniauth-openid",
    "@blazetrails/omniauth-openid-connect",
    "@blazetrails/omniauth-saml",
  ],
};
