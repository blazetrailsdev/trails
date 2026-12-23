import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Time } from "@blazetrails/date";
import { DataSource, Timezone, TZInfo } from "../lib/index.js";
import { loadPath } from "./tzinfo-data2/load-path.js";

describe("TCRubyTimeTimezone", () => {
  let origDataSource: DataSource;

  beforeAll(async () => {
    Object.assign(TZInfo.loadPath, loadPath);
    await TZInfo.DataSources.RubyDataSource.load();
    origDataSource = DataSource.get();
    DataSource.set(new TZInfo.DataSources.RubyDataSource());
  });

  afterAll(() => {
    DataSource.set(origDataSource);
  });

  it("new time with time zone paris", () => {
    const tz = Timezone.get("Europe/Paris");

    const stdTime = Time.new(2018, 12, 1, 0, 0, 0, tz);
    expect(stdTime.zone).toBe(tz);
    expect(stdTime.utcOffset).toBe(3600);
    expect(stdTime.getutc()).toEqual(Time.utc(2018, 11, 30, 23, 0, 0));

    const dstTime = Time.new(2018, 6, 1, 0, 0, 0, tz);
    expect(dstTime.zone).toBe(tz);
    expect(dstTime.utcOffset).toBe(7200);
    expect(dstTime.getutc()).toEqual(Time.utc(2018, 5, 31, 22, 0, 0));
  });

  it("new time with time zone new york", () => {
    const tz = Timezone.get("America/New_York");

    const stdTime = Time.new(2018, 12, 1, 0, 0, 0, tz);
    expect(stdTime.zone).toBe(tz);
    expect(stdTime.utcOffset).toBe(-18000);
    expect(stdTime.getutc()).toEqual(Time.utc(2018, 12, 1, 5, 0, 0));

    const dstTime = Time.new(2018, 6, 1, 0, 0, 0, tz);
    expect(dstTime.zone).toBe(tz);
    expect(dstTime.utcOffset).toBe(-14400);
    expect(dstTime.getutc()).toEqual(Time.utc(2018, 6, 1, 4, 0, 0));
  });

  it("time at with time zone paris", () => {
    const tz = Timezone.get("Europe/Paris");

    const stdTime = Time.at(1543618800, { in: tz });
    expect(stdTime.zone).toBe(tz);
    expect(stdTime.utcOffset).toBe(3600);
    expect(stdTime.year).toBe(2018);
    expect(stdTime.month).toBe(12);
    expect(stdTime.day).toBe(1);
    expect(stdTime.hour).toBe(0);
    expect(stdTime.min).toBe(0);
    expect(stdTime.sec).toBe(0);

    const dstTime = Time.at(1527804000, { in: tz });
    expect(dstTime.zone).toBe(tz);
    expect(dstTime.utcOffset).toBe(7200);
    expect(dstTime.year).toBe(2018);
    expect(dstTime.month).toBe(6);
    expect(dstTime.day).toBe(1);
    expect(dstTime.hour).toBe(0);
    expect(dstTime.min).toBe(0);
    expect(dstTime.sec).toBe(0);
  });

  it("time at with time zone new york", () => {
    const tz = Timezone.get("America/New_York");

    const stdTime = Time.at(1543640400, { in: tz });
    expect(stdTime.zone).toBe(tz);
    expect(stdTime.utcOffset).toBe(-18000);
    expect(stdTime.year).toBe(2018);
    expect(stdTime.month).toBe(12);
    expect(stdTime.day).toBe(1);
    expect(stdTime.hour).toBe(0);
    expect(stdTime.min).toBe(0);
    expect(stdTime.sec).toBe(0);

    const dstTime = Time.at(1527825600, { in: tz });
    expect(dstTime.zone).toBe(tz);
    expect(dstTime.utcOffset).toBe(-14400);
    expect(dstTime.year).toBe(2018);
    expect(dstTime.month).toBe(6);
    expect(dstTime.day).toBe(1);
    expect(dstTime.hour).toBe(0);
    expect(dstTime.min).toBe(0);
    expect(dstTime.sec).toBe(0);
  });
});
