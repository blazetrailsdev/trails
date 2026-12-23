import { OmniAuth } from "@blazetrails/omniauth";
import { Logger } from "@blazetrails/ruby-compat/logger";
import "../lib/omniauth-oauth2.js";

OmniAuth.config().logger = new Logger(null);
