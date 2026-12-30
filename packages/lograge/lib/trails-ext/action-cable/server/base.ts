import { Base } from "@blazetrails/actioncable/server/base";
import { mattrAccessor } from "@blazetrails/activesupport";
import { SilentLogger } from "../../../silent-logger.js";

mattrAccessor.call(Base, "logger");
(Base as { logger: unknown }).logger = new SilentLogger(Base.config.logger);
