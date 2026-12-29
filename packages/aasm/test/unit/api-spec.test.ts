/* eslint-disable @typescript-eslint/no-explicit-any */
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { describe, expect, it } from "vitest";
import { PersistedState } from "../models/active-record/persisted-state.js";
import { ProvidedAndPersistedState } from "../models/active-record/provided-and-persisted-state.js";
import { DefaultState } from "../models/default-state.js";
import { ProvidedState } from "../models/provided-state.js";
import { loadSchema } from "../support/schema.js";
import "../test-helper.js";

loadSchema(PersistedState, ProvidedAndPersistedState);

describe("reading the current state", () => {
  it("uses the AASM default", async () => {
    expect(new DefaultState().aasm().currentState).toBe("alpha");
  });

  it("uses display option", async () => {
    expect(new DefaultState().aasm().humanState).toBe("ALPHA");
  });

  it("uses the provided method", async () => {
    expect(new ProvidedState().aasm().currentState).toBe("beta");
  });

  it("uses the persistence storage", async () => {
    expect(new PersistedState().aasm().currentState).toBe("alpha");
  });

  it("uses the provided method even if persisted", async () => {
    expect(new ProvidedAndPersistedState().aasm().currentState).toBe("gamma");
  });

  describe("after dup", () => {
    it("uses the persistence storage", async () => {
      const source: any = await PersistedState.createBang();
      const copy: any = rbObjDup(source);
      await copy.saveBang();

      await copy.releaseBang();

      expect(source.aasm_state).toBe("alpha");
      expect(source.aasm().currentState).toBe("alpha");

      const source2: any = await PersistedState.find(source.id);
      expect((await source2.reload()).aasm_state).toBe("alpha");
      expect(source2.aasm().currentState).toBe("alpha");

      expect(copy.aasm_state).toBe("beta");
      expect(copy.aasm().currentState).toBe("beta");
    });
  });
});

describe("writing and persisting the current state", () => {
  it("uses the AASM default", async () => {
    const o: any = new DefaultState();
    await o.releaseBang();
    expect(o.persistedStore).toBeNull();
  });

  it("uses the provided method", async () => {
    const o: any = new ProvidedState();
    await o.releaseBang();
    expect(o.persistedStore).toBe("beta");
  });

  it("uses the persistence storage", async () => {
    const o: any = new PersistedState();
    await o.releaseBang();
    expect(o.persistedStore).toBeNull();
  });

  it("uses the provided method even if persisted", async () => {
    const o: any = new ProvidedAndPersistedState();
    await o.releaseBang();
    expect(o.persistedStore).toBe("beta");
  });
});

describe("writing the current state without persisting it", () => {
  it("uses the AASM default", async () => {
    const o: any = new DefaultState();
    await o.release();
    expect(o.transientStore).toBeNull();
  });

  it("uses the provided method", async () => {
    const o: any = new ProvidedState();
    await o.release();
    expect(o.transientStore).toBe("beta");
  });

  it("uses the persistence storage", async () => {
    const o: any = new PersistedState();
    await o.release();
    expect(o.transientStore).toBeNull();
  });

  it("uses the provided method even if persisted", async () => {
    const o: any = new ProvidedAndPersistedState();
    await o.release();
    expect(o.transientStore).toBe("beta");
  });
});
