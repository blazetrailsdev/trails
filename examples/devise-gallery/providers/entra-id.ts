import { Devise } from "@blazetrails/devise";
import "@blazetrails/omniauth-entra-id";
import { env } from "@blazetrails/ruby-compat/process-adapter";

Devise.setup((config) => {
  config.omniauth("entra_id", {
    clientId: env.ENTRA_CLIENT_ID,
    clientSecret: env.ENTRA_CLIENT_SECRET,
    tenantId: env.ENTRA_TENANT_ID,
  });
});
