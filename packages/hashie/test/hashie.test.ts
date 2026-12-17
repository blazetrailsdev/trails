import "@blazetrails/date";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Hashie } from "../lib/hashie.js";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { StringIO } from "@blazetrails/ruby-compat/string-io";

describe("Hashie", () => {
  describe(".logger", () => {
    let log: StringIO;
    let originalLogger: Logger;

    beforeEach(() => {
      log = new StringIO();
      originalLogger = Hashie.logger;
      Hashie.logger = new Logger(log);
    });

    afterEach(() => {
      Hashie.logger = originalLogger;
    });

    it("is available via an accessor", () => {
      Hashie.logger.info("Fee fi fo fum");

      expect(log.string()).toMatch("Fee fi fo fum");
    });
  });
});
