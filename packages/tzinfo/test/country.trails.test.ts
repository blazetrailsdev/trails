import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Country, DataSource, TZInfo } from "../lib/index.js";
import { loadPath } from "./tzinfo-data2/load-path.js";

describe("TCCountry", () => {
  let origDataSource: DataSource;

  beforeAll(async () => {
    Object.assign(TZInfo.loadPath, loadPath);
    await TZInfo.DataSources.RubyDataSource.load();
  });

  beforeEach(() => {
    origDataSource = DataSource.get();
    DataSource.set(new TZInfo.DataSources.RubyDataSource());
  });

  afterEach(() => {
    DataSource.set(origDataSource);
  });

  it("=~ operator matches against code", () => {
    const c = Country.get("GB");
    expect(c.matchOperator(/^GB$/)).toBe(0);
    expect(c.matchOperator(/B/)).toBe(1);
  });

  it("=~ operator returns nil when regexp does not match", () => {
    const c = Country.get("GB");
    expect(c.matchOperator(/US/)).toBeNull();
  });
});
