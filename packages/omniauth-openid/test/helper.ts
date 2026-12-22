import { OmniAuth } from "@blazetrails/omniauth";
import { Logger } from "@blazetrails/ruby-compat/logger";
import "../lib/omniauth-openid.js";

OmniAuth.config().logger = new Logger(null);
OmniAuth.config().setRequestValidationPhase((_env: unknown) => null);
