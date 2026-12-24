import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import { Date as RubyDate } from "@blazetrails/date";
import { StandardError } from "@blazetrails/ruby-compat";
import {
  selectDate,
  selectTime,
  distanceOfTimeInWords,
  distanceOfTimeInWordsToNow,
  timeAgoInWords,
} from "../../lib/helpers/date-helper.js";

const SECOND = 1000;

describe("DateHelperTest", () => {
  it("accepts the Temporal.Instant ActiveRecord returns for a datetime column", () => {
    const from = Temporal.Instant.fromEpochMilliseconds(Date.UTC(2004, 5, 6, 21, 45, 0));
    const to = Temporal.Instant.fromEpochMilliseconds(Date.UTC(2004, 5, 6, 22, 45, 0));
    expect(distanceOfTimeInWords(from, to)).toBe("about 1 hour");
    expect(timeAgoInWords(Temporal.Instant.fromEpochMilliseconds(Date.now() - 60_000))).toBe(
      "1 minute",
    );
  });

  it("aliases distance_of_time_in_words_to_now to time_ago_in_words", () => {
    const past = new Date(Date.now() - 15 * SECOND);
    expect(distanceOfTimeInWordsToNow(past, { includeSeconds: true })).toBe("less than 20 seconds");
  });

  it("supports custom scope via I18n lookup", () => {
    expect(distanceOfTimeInWords(0, 60, { scope: "datetime.distance_in_words" })).toBe("1 minute");
  });

  it("selects a Date class instance with discard_day", () => {
    const date = new RubyDate(2004, 6, 15);
    const discarded = String(selectDate(date, { discardDay: true }));
    expect(discarded).toContain('name="date[day]" value="1"');
    expect(discarded).toContain('<option value="6" selected="selected">June</option>');
  });

  it("select_time reads a Date's private zero hour and minute", () => {
    const html = String(selectTime(new RubyDate(2003, 8, 16)));
    expect(html).toContain('<option value="00" selected="selected">00</option>');
    expect(html).not.toContain('<option value="01" selected="selected">');
  });
});

describe("DateHelperTest date.order from a YAML locale file", () => {
  const loadPath = I18n.loadPath();
  let dir: string;

  beforeEach(async () => {
    I18n.registerFileReader((filename) => readFile(filename, "utf8"));
    dir = await mkdtemp(join(tmpdir(), "date-order-"));
  });

  afterEach(async () => {
    await I18n.setLoadPath(loadPath);
    await rm(dir, { recursive: true, force: true });
  });

  async function selectedOrder(order: string[]): Promise<string[]> {
    const filename = join(dir, "date-order.yml");
    const items = order.map((o) => `      - ${o}\n`).join("");
    await writeFile(filename, `date-order:\n  date:\n    order:\n${items}`);
    await I18n.setLoadPath([...loadPath, filename]);
    const html = String(
      selectDate(new RubyDate(2004, 6, 15), {
        locale: "date-order",
        useMonthNames: RubyDate.MONTHNAMES,
      }),
    );
    return [...html.matchAll(/<select[^>]* name="date\[(\w+)\]"/g)].map((match) => match[1]);
  }

  it("orders the selects by a list of Symbols", async () => {
    expect(await selectedOrder([":day", ":month", ":year"])).toEqual(["day", "month", "year"]);
  });

  it("orders the selects by a list of Strings", async () => {
    expect(await selectedOrder(["day", "month", "year"])).toEqual(["day", "month", "year"]);
  });

  it("raises for a Symbol that is not a date part", async () => {
    const error = await selectedOrder([":day", ":mois", ":year"]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StandardError);
    expect((error as Error).message).toBe(
      "date-order.date.order only accepts :year, :month and :day",
    );
  });
});
