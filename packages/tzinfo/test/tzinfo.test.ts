import { describe, expect, it, vi } from "vitest";
import { DataSource, TZInfo } from "../lib/index.js";

describe("TCTZInfo", () => {
  it("eager load", () => {
    const testDataSource = new DataSource();
    const eagerLoadBang = vi.spyOn(testDataSource, "eagerLoadBang").mockReturnValue(null);

    const origDataSource = DataSource.get();
    DataSource.set(testDataSource);
    try {
      expect(TZInfo.eagerLoadBang()).toBeNull();
      expect(eagerLoadBang).toHaveBeenCalledOnce();
      expect(eagerLoadBang).toHaveBeenCalledWith();
    } finally {
      DataSource.set(origDataSource);
    }
  });
});
