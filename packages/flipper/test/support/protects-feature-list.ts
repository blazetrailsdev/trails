import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Set } from "@blazetrails/ruby-compat/set";
import { beforeEach, expect, it } from "vitest";
import type { Adapter } from "../../lib/adapter.js";
import type { Feature } from "../../lib/feature.js";
import { Flipper } from "../../lib/flipper.js";
import type { Gate } from "../../lib/gate.js";

export function anAdapterThatProtectsItsFeatureList(
  newSubject: () => Adapter | Promise<Adapter>,
  addReservedNameToList: (subject: Adapter) => unknown,
): void {
  let subject: Adapter;
  let feature: Feature;
  let boolean: Gate;

  beforeEach(async () => {
    subject = await newSubject();
    feature = new Flipper.Feature("flipper_features", subject);
    boolean = feature.gate("boolean")!;
    await subject.add(new Flipper.Feature("search", subject));
  });

  it("refuses writes to a feature named flipper_features", async () => {
    for (const write of [
      () => subject.add(feature),
      () => subject.enable(feature, boolean, new Flipper.Types.Boolean(true)),
      () => subject.disable(feature, boolean, new Flipper.Types.Boolean(false)),
      () => subject.clear(feature),
    ]) {
      const raised = expect(write()).rejects;
      await raised.toThrow(ArgumentError);
      await raised.toThrow(/"flipper_features" is reserved/);
    }

    expect(await subject.features()).toEqualRuby(new Set(["search"]));
    expect(Object.keys(await subject.getAll())).toEqual(["search"]);
  });

  it("removes a flipper_features entry from the list without deleting the list", async () => {
    await addReservedNameToList(subject);
    expect(await subject.features()).toEqualRuby(new Set(["search", "flipper_features"]));

    expect(await subject.remove(feature)).toBe(true);

    expect(await subject.features()).toEqualRuby(new Set(["search"]));
    expect(Object.keys(await subject.getAll())).toEqual(["search"]);
  });
}

export function anAdapterThatProtectsItsSyncVersionKey(
  newSubject: () => Adapter | Promise<Adapter>,
): void {
  const reservedName = Flipper.SyncVersion.KEY;
  let subject: Adapter;
  let feature: Feature;
  let boolean: Gate;
  const version = new Flipper.SyncVersion("scope", 10);

  beforeEach(async () => {
    subject = await newSubject();
    feature = new Flipper.Feature(reservedName, subject);
    boolean = feature.gate("boolean")!;
    await subject.setSyncVersion(version);
  });

  it("refuses writes to a feature named after the sync version key", async () => {
    for (const write of [
      () => subject.add(feature),
      () => subject.enable(feature, boolean, new Flipper.Types.Boolean(true)),
      () => subject.disable(feature, boolean, new Flipper.Types.Boolean(false)),
      () => subject.clear(feature),
    ]) {
      await expect(write()).rejects.toThrow(new Flipper.ReservedKeyError(reservedName));
    }
    await expect(subject.add(new Flipper.Feature("__flipper_other", subject))).rejects.toThrow(
      Flipper.ReservedKeyError,
    );

    expect(await subject.features()).toEqualRuby(new Set());
    expect(await subject.syncVersion()).toEqualRuby(version);
  });

  it("keeps the sync version when that feature is removed", async () => {
    expect(await subject.remove(feature)).toBe(true);
    expect(await subject.syncVersion()).toEqualRuby(version);
  });
}
