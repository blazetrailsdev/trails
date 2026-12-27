import { OmniAuth } from "@blazetrails/omniauth";
import { Logger } from "@blazetrails/ruby-compat/logger";
import "../lib/omniauth-github.js";

OmniAuth.config().logger = new Logger(null);
