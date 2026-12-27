import { ActiveModel } from "@blazetrails/activemodel";
import { afterEach, describe, expect, it, vi } from "vitest";

describe("ActiveModel.eager_load!", () => {
  afterEach(() => vi.restoreAllMocks());

  it("eager loads the serializers when only the package is imported", async () => {
    const eagerLoad = vi.spyOn(ActiveModel.Serializers, "eagerLoadBang");
    await ActiveModel.eagerLoadBang();
    expect(eagerLoad).toHaveBeenCalledOnce();
  });
});
