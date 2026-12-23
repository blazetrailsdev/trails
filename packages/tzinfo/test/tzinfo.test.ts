import { describe, expect, it } from "vitest";
import { DataSource, TZInfo } from "../lib/index.js";

class MockDataSource extends DataSource {
  private calls = 0;

  override eagerLoadBang(): null {
    this.calls += 1;
    return null;
  }

  verify(): void {
    expect(this.calls).toBe(1);
  }
}

describe("TCTZInfo", () => {
  it("eager load", () => {
    const testDataSource = new MockDataSource();

    const origDataSource = DataSource.get();
    DataSource.set(testDataSource);
    try {
      expect(TZInfo.eagerLoadBang()).toBeNull();
      testDataSource.verify();
    } finally {
      DataSource.set(origDataSource);
    }
  });
});
