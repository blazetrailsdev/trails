import { Devise } from "@blazetrails/devise-webauthn";
import { Trails } from "@blazetrails/trailties";
import { WebAuthn } from "@blazetrails/webauthn";

const { actionMailer, forceSsl } = Trails.application.config;
const { protocol, host, port } = actionMailer.defaultUrlOptions as {
  protocol?: string;
  host: string;
  port?: number;
};

WebAuthn.configure((config) => {
  const scheme = protocol ?? (forceSsl ? "https:" : "http:");
  config.allowedOrigins = [`${scheme}//${host}${port == null ? "" : `:${port}`}`];
  config.rpName = "Devise gallery";
});

Devise.Webauthn.challengeStore = "cache";
