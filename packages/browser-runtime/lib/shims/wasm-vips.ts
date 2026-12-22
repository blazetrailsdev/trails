import type { Vips } from "wasm-vips";
import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";

type Method = (this: unknown, ...args: unknown[]) => unknown;

if (!globalThis.crossOriginIsolated) {
  throw Object.assign(
    new Error(
      "Cannot find package 'wasm-vips': it needs SharedArrayBuffer, and this browser does not isolate the runtime's frame (Document-Isolation-Policy)",
    ),
    { code: "ERR_MODULE_NOT_FOUND" },
  );
}

const { default: load } = await import("wasm-vips");
const urls: Record<string, string> = {
  "vips.wasm": (await import("wasm-vips/vips.wasm?url")).default,
  "vips-heif.wasm": (await import("wasm-vips/vips-heif.wasm?url")).default,
  "vips-resvg.wasm": (await import("wasm-vips/vips-resvg.wasm?url")).default,
};

function shareFiles(vips: Vips): void {
  const memory = vips.FS;
  const copied = new Set<string>();
  const nameOf = (path: string) => getPath().resolve(path.replace(/\[[^[\]]*\]$/, ""));
  const makeDirectory = (path: string) => memory.createPath("/", getPath().dirname(path).slice(1));
  const copyIn = (path: string) => {
    for (const name of copied) {
      if (getFs().existsSync(name)) continue;
      memory.unlink(name);
      copied.delete(name);
    }
    const name = nameOf(path);
    if (!getFs().existsSync(name)) return;
    makeDirectory(name);
    memory.writeFile(name, getFs().readFileSync(name));
    copied.add(name);
  };
  const copyOut = (path: string) => {
    const name = nameOf(path);
    getFs().writeFileSync(name, memory.readFile(name));
    memory.unlink(name);
    copied.delete(name);
  };
  const wrap = (
    owner: object,
    names: RegExp,
    around: (path: string, call: () => unknown) => unknown,
  ) => {
    for (const name of Object.getOwnPropertyNames(owner)) {
      if (!names.test(name)) continue;
      const method = Reflect.get(owner, name) as Method;
      const shared: Method = function (this: unknown, ...args) {
        const call = () => method.apply(this, args);
        return typeof args[0] === "string" ? around(args[0], call) : call();
      };
      Reflect.set(owner, name, Object.assign(shared, method));
    }
  };
  wrap(vips.Image, /^(newFromFile|thumbnail|\w+load)$/, (path, call) => {
    copyIn(path);
    return call();
  });
  wrap(vips.Image.prototype, /^(writeToFile|\w+save)$/, (path, call) => {
    makeDirectory(nameOf(path));
    const saved = call();
    copyOut(path);
    return saved;
  });
}

export default async function (options: Record<string, unknown> = {}): Promise<Vips> {
  const vips = await load({ ...options, locateFile: (file: string) => urls[file] ?? file });
  shareFiles(vips);
  return vips;
}
