import { afterEach, beforeEach, describe, it } from "vitest";
import { assertEqual } from "@blazetrails/activesupport/testing/assertions";
import { setAvailableLocales } from "@blazetrails/i18n";
import "./helper.js";
import { TranslatedHelloJob } from "./jobs/translated-hello-job.js";
import { TranslatedRaisingJob } from "./jobs/translated-raising-job.js";
import { JobBuffer } from "./support/job-buffer.js";

describe("TranslationTest", () => {
  beforeEach(() => {
    JobBuffer.clear();
    setAvailableLocales(["en", "de"]);
  });

  afterEach(() => {
    setAvailableLocales(["en"]);
  });

  it("it performs the job in the given locale", async () => {
    const job = new TranslatedHelloJob("Johannes");
    job.locale = "de";
    await job.performNow();
    assertEqual("Johannes says Guten Tag", JobBuffer.lastValue());
  });

  it("it runs the exception handler in the given locale", async () => {
    const job = new TranslatedRaisingJob();
    job.locale = "de";
    await job.performNow();
    assertEqual("de", JobBuffer.lastValue());
  });
});
