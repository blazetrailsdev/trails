import { afterEach, describe, expect, it, vi } from "vitest";
import {
  __INTERNAL_resetProcessAdapter_TEST_ONLY,
  atExit,
  getProcessAdapter,
  processAdapterConfig,
  runtime,
  runtimeVersion,
} from "../lib/process-adapter.js";

const realProcess = globalThis.process;

function stubVersions(versions: Record<string, string>): void {
  vi.stubGlobal(
    "process",
    new Proxy(realProcess, {
      get: (target, key) => (key === "versions" ? versions : Reflect.get(target, key, target)),
    }),
  );
  __INTERNAL_resetProcessAdapter_TEST_ONLY();
}

describe("runtime", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
  });

  it("answers node without process.versions.bun", () => {
    stubVersions({ node: "26.0.0" });
    expect(runtime()).toBe("node");
    expect(runtimeVersion()).toBe("26.0.0");
    expect(processAdapterConfig.adapter).toBe(null);
    expect(getProcessAdapter().registerGenerationalLoader).toBeTypeOf("function");
    expect(processAdapterConfig.adapter).toBe("node");
  });

  it("selects the Bun adapter when process.versions.bun is set", () => {
    stubVersions({ node: "24.3.0", bun: "1.3.6" });
    expect(runtime()).toBe("bun");
    expect(runtimeVersion()).toBe("1.3.6");
    const adapter = getProcessAdapter();
    expect(processAdapterConfig.adapter).toBe("bun");
    expect(adapter.registerGenerationalLoader).toBeTypeOf("function");
    vi.stubGlobal("Bun", { version: "1.3.14", semver: { order: () => -1 } });
    expect(() => adapter.registerGenerationalLoader!(() => undefined)).toThrow(
      "registerGenerationalLoader() requires Bun >= 1.4.0 (running 1.3.14)",
    );
    expect(adapter.cwd()).toBe(realProcess.cwd());
    expect(adapter.pid()).toBe(realProcess.pid);
  });

  it("reads the Bun global when there is no host process", () => {
    vi.stubGlobal("process", undefined);
    const withoutBun = runtime();
    vi.stubGlobal("Bun", { version: "1.4.0" });
    const withBun = runtime();
    vi.unstubAllGlobals();
    expect([withoutBun, withBun]).toEqual(["node", "bun"]);
  });

  it.skipIf(realProcess.versions.bun === undefined)(
    "real Bun sets process.versions.node, which auto-registration reads",
    () => {
      expect(realProcess.versions.node).toBeTypeOf("string");
      getProcessAdapter();
      expect(processAdapterConfig.adapter).toBe("bun");
    },
  );
});

describe("node stdio", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
  });

  it("writes stdout and stderr blocking, as Ruby's fd 1 and 2 are, so exit drops no output", () => {
    const setBlocking = vi.fn();
    const stream = (s: object) =>
      new Proxy(s, {
        get: (target, key) =>
          key === "_handle" ? { setBlocking } : Reflect.get(target, key, target),
      });
    const stdout = stream(realProcess.stdout);
    const stderr = stream(realProcess.stderr);
    vi.stubGlobal(
      "process",
      new Proxy(realProcess, {
        get: (target, key) =>
          key === "stdout"
            ? stdout
            : key === "stderr"
              ? stderr
              : key === "versions"
                ? { node: "26.0.0" }
                : Reflect.get(target, key, target),
      }),
    );
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
    getProcessAdapter();
    expect(setBlocking.mock.calls).toEqual([[true], [true]]);
  });
});

describe("the Bun stdio writes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
  });

  it("writes stdout and stderr with a blocking writeSync on Bun, retrying EAGAIN", () => {
    const written: [number, string][] = [];
    let again = true;
    const fs = {
      writeSync(fd: number, buffer: Uint8Array, offset: number): number {
        if (again) {
          again = false;
          throw Object.assign(new Error("EAGAIN"), { code: "EAGAIN" });
        }
        const end = Math.min(buffer.length, offset + 3);
        written.push([fd, new TextDecoder().decode(buffer.subarray(offset, end))]);
        return end - offset;
      },
    };
    const streamWithoutHandle = (stream: NodeJS.WriteStream) =>
      new Proxy(stream, {
        get: (target, key) => (key === "_handle" ? undefined : Reflect.get(target, key, target)),
      });
    vi.stubGlobal(
      "process",
      new Proxy(realProcess, {
        get: (target, key) => {
          if (key === "versions") return { node: "24.3.0", bun: "1.3.6" };
          if (key === "stdout") return streamWithoutHandle(target.stdout);
          if (key === "stderr") return streamWithoutHandle(target.stderr);
          if (key === "getBuiltinModule") {
            return (id: string) => (id === "node:fs" ? fs : target.getBuiltinModule(id));
          }
          return Reflect.get(target, key, target);
        },
      }),
    );
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
    const adapter = getProcessAdapter();
    adapter.stdout.write("hello");
    adapter.stderr.write("oops");
    expect(written).toEqual([
      [1, "hel"],
      [1, "lo"],
      [2, "oop"],
      [2, "s"],
    ]);
  });

  it("leaves a Node stream with no setBlocking on its own write", () => {
    const calls: string[] = [];
    const stdout = new Proxy(realProcess.stdout, {
      get: (target, key) =>
        key === "_handle"
          ? undefined
          : key === "write"
            ? (chunk: string) => calls.push(chunk)
            : Reflect.get(target, key, target),
    });
    vi.stubGlobal(
      "process",
      new Proxy(realProcess, {
        get: (target, key) => (key === "stdout" ? stdout : Reflect.get(target, key, target)),
      }),
    );
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
    getProcessAdapter().stdout.write("hi");
    expect(calls).toEqual(["hi"]);
  });
});

describe("atExit", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    __INTERNAL_resetProcessAdapter_TEST_ONLY();
  });

  it("runs newest first and before an exit listener registered earlier", () => {
    const order: string[] = [];
    const listeners = [() => order.push("listener")] as (() => void)[];
    const methods: Record<PropertyKey, unknown> = {
      on: (event: string, handler: () => void) => event === "exit" && listeners.push(handler),
      prependListener: (event: string, handler: () => void) =>
        event === "exit" && listeners.unshift(handler),
    };
    vi.stubGlobal(
      "process",
      new Proxy(realProcess, {
        get: (target, key) => methods[key] ?? Reflect.get(target, key, target),
      }),
    );
    __INTERNAL_resetProcessAdapter_TEST_ONLY();

    atExit(() => order.push("first"));
    atExit(() => order.push("second"));
    listeners.forEach((listener) => listener());

    expect(order).toEqual(["second", "first", "listener"]);
  });
});
