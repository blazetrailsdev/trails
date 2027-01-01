import { beforeEach, describe, expect, it, vi } from "vitest";
import { OperationLogger } from "../../lib/adapters/operation-logger.js";
import { PStore } from "../../lib/adapters/pstore.js";
import { Flipper } from "../../lib/flipper.js";

const { AdapterBuilder } = Flipper;
const { Memoizable, Memory, Strict } = Flipper.Adapters;

describe("Flipper::AdapterBuilder", () => {
  let subject: InstanceType<typeof AdapterBuilder>;

  beforeEach(() => {
    subject = new AdapterBuilder();
  });

  describe("#initialize", () => {
    it("instance_eval's block with no arg", () => {
      let called = false;
      const selfInBlock: unknown[] = [];

      new AdapterBuilder(function () {
        called = true;
        selfInBlock.push(this);
      });

      expect(selfInBlock[0]).toBeExactInstanceOf(AdapterBuilder);
      expect(called).toBe(true);
    });

    it("evals block with arg", function (this: unknown) {
      let called = false;
      const selfOutsideBlock = [this];
      const selfInBlock: unknown[] = [];

      new AdapterBuilder((arg) => {
        called = true;
        selfInBlock.push(this);
        expect(arg).toBeExactInstanceOf(AdapterBuilder);
      });

      expect(selfInBlock[0]).toBe(selfOutsideBlock[0]);
      expect(called).toBe(true);
    });
  });

  describe("#use", () => {
    it("wraps the store adapter with the given adapter", () => {
      subject.use(Memoizable);
      subject.use(Strict, "warn");

      const memoizableAdapter = subject.toAdapter();
      const strictAdapter = memoizableAdapter.adapter as InstanceType<typeof Strict>;
      const memoryAdapter = strictAdapter.adapter;

      expect(memoizableAdapter).toBeExactInstanceOf(Memoizable);
      expect(strictAdapter).toBeExactInstanceOf(Strict);
      expect(strictAdapter.handler).toBe("warn");
      expect(memoryAdapter).toBeExactInstanceOf(Memory);
    });

    it("passes block to adapter initializer", () => {
      const expectedBlock = () => {};
      const adapter = new Memory();
      const adapterClass = vi.fn(function (_adapter: unknown, block: unknown) {
        expect(block).toBe(expectedBlock);
        return adapter;
      });

      subject.use(adapterClass as never, expectedBlock);

      expect(subject.toAdapter()).toBe(adapter);
      expect(adapterClass).toHaveBeenCalledOnce();
    });
  });

  describe("#wrap", () => {
    it("wraps an adapter with the adapters added with use", () => {
      subject.use(Strict, "warn");
      const store = subject.buildStore();

      const adapter = subject.wrap(new OperationLogger(store));

      expect(store).toBeExactInstanceOf(Memory);
      expect(adapter).toBeExactInstanceOf(Strict);
      expect(adapter.adapter).toBeExactInstanceOf(OperationLogger);
      expect(adapter.adapter!.adapter).toBe(store);
    });
  });

  describe("#store", () => {
    it("defaults to memory adapter", () => {
      expect(subject.toAdapter()).toBeExactInstanceOf(Memory);
    });

    it("only saves one store", () => {
      subject.store(PStore);
      expect(subject.toAdapter()).toBeExactInstanceOf(PStore);

      subject.store(Memory);
      expect(subject.toAdapter()).toBeExactInstanceOf(Memory);
    });
  });
});
