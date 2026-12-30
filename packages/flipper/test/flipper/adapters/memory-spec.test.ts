import { describe } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import {
  aFlipperAdapter,
  anAdapterThatStoresItsSyncVersion,
} from "../../../lib/spec/shared-adapter-specs.js";

const describedClass = Flipper.Adapters.Memory;

describe("Flipper::Adapters::Memory", () => {
  const source = {};

  describe("threadsafe: true", () => {
    const subject = () => new describedClass(source, { threadsafe: true });

    aFlipperAdapter(subject);
    anAdapterThatStoresItsSyncVersion(subject);
  });

  describe("threadsafe: false", () => {
    const subject = () => new describedClass(source, { threadsafe: false });

    aFlipperAdapter(subject);
    anAdapterThatStoresItsSyncVersion(subject);
  });
});
