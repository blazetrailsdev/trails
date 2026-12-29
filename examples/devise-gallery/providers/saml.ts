import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-saml";

const IDP_CERT = `-----BEGIN CERTIFICATE-----
your provider's signing certificate
-----END CERTIFICATE-----`;

Devise.setup((config) => {
  config.omniauth("saml", {
    spEntityId: "https://your-app.example/users/auth/saml/metadata",
    assertionConsumerServiceUrl: "https://your-app.example/users/auth/saml/callback",
    idpEntityId: "https://idp.example.com/metadata",
    idpSsoServiceUrl: "https://idp.example.com/sso",
    idpCert: IDP_CERT,
    nameIdentifierFormat: "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
    sloEnabled: false,
  });
});
