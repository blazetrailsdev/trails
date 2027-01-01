import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parentPort, workerData } from "node:worker_threads";
import { rbModName } from "../packages/ruby-compat/dist/object.js";

/**
 * The Ruby class path of each `const_set` receiver that ported-constants.ts reads. It loads the
 * module that has the receiver, so it runs in a worker: the modules ported-constants.ts reads are
 * not to be loaded before it has read what each package's own entry seats.
 */

export interface Receiver {
  /** The built file the `constSet` call is in. */
  built: string;
  /** The module the receiver is imported from, or null where the file itself has it. */
  from: string | null;
  /** The name that module exports it by, `CSS` or `LogStash.Util`. */
  name: string;
}

async function ownerOf({ built, from, name }: Receiver): Promise<string | null> {
  const file = from === null ? built : createRequire(built).resolve(from);
  const module: unknown = await import(pathToFileURL(file).href);
  const owner = name.split(".").reduce<unknown>((space, key) => {
    return space == null ? undefined : Reflect.get(Object(space), key);
  }, module);
  return owner == null ? null : rbModName(owner);
}

const owners: (string | null)[] = [];
for (const receiver of workerData as Receiver[]) {
  owners.push(await ownerOf(receiver));
}
parentPort!.postMessage(owners);
