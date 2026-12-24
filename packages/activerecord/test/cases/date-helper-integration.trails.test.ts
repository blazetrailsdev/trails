import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { I18n } from "@blazetrails/activemodel";
import { timeAgoInWords, distanceOfTimeInWords } from "@blazetrails/actionview";
import type { Time } from "@blazetrails/date";
import { fixtures } from "../support/use-fixtures.js";

describe("DateHelperTest", () => {
  const { topics } = fixtures(["topics"]);
  let oldBackend: ReturnType<typeof I18n.backend>;

  beforeEach(() => {
    oldBackend = I18n.backend();
    I18n.setBackend(new I18n.Simple());
  });

  afterEach(() => {
    I18n.setBackend(oldBackend);
  });

  it("takes an ActiveRecord datetime column with no conversion at the call site", async () => {
    const topic = await topics("first");
    const writtenOn = (topic as unknown as { written_on: Time }).written_on;
    expect(typeof writtenOn.toF()).toBe("number");

    const anHourLater = new Date(writtenOn.toF() * 1000 + 60 * 60 * 1000);
    expect(distanceOfTimeInWords(writtenOn, anHourLater)).toBe("about 1 hour");
    expect(timeAgoInWords(writtenOn)).toMatch(/years$/);
  });
});
