import { Base } from "@blazetrails/actioncable/server/base";
import { mattrAccessor } from "@blazetrails/activesupport";
import { SilentLogger } from "../../../silent-logger.js";

declare module "@blazetrails/actioncable/server/base" {
  interface Base {
    logger: { debug(progname: unknown, block: () => unknown): unknown };
  }
}

mattrAccessor.call(Base, "logger");
(Base as { logger: unknown }).logger = new SilentLogger(Base.config.logger);
