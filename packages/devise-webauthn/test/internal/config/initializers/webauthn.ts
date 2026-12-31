import { WebAuthn } from "@blazetrails/webauthn";

WebAuthn.configure((config) => {
  config.allowedOrigins = ["http://localhost:9292"];

  config.rpName = "Example Inc.";

  config.rpId = "localhost";
});
