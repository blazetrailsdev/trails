import { stdout } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";

/** @noRailsEquivalent PERMANENT */
export class UnknownPlugin extends RuntimeError {}

/** @noRailsEquivalent PERMANENT */
export class LogWriter {
  /** @noRailsEquivalent PERMANENT */
  log(str: string): void {
    stdout.write(`${str}\n`);
  }
}

type Hook = () => unknown;

/** @noRailsEquivalent PERMANENT */
export class Events {
  #hooks: Record<"booted" | "stopped" | "restart", Hook[]> = {
    booted: [],
    stopped: [],
    restart: [],
  };

  /** @noRailsEquivalent PERMANENT */
  afterBooted(block: Hook): void {
    this.#hooks.booted.push(block);
  }

  /** @noRailsEquivalent PERMANENT */
  afterStopped(block: Hook): void {
    this.#hooks.stopped.push(block);
  }

  /** @noRailsEquivalent PERMANENT */
  beforeRestart(block: Hook): void {
    this.#hooks.restart.push(block);
  }

  /** @noRailsEquivalent PERMANENT */
  async fireAfterBooted(): Promise<void> {
    for (const hook of this.#hooks.booted) await hook();
  }

  /** @noRailsEquivalent PERMANENT */
  async fireAfterStopped(): Promise<void> {
    for (const hook of this.#hooks.stopped) await hook();
  }

  /** @noRailsEquivalent PERMANENT */
  async fireBeforeRestart(): Promise<void> {
    for (const hook of this.#hooks.restart) await hook();
  }
}

/** @noRailsEquivalent PERMANENT */
export interface Launcher {
  /** @noRailsEquivalent PERMANENT */
  readonly options: { [key: string]: unknown };
  /** @noRailsEquivalent PERMANENT */
  readonly events: Events;
  /** @noRailsEquivalent PERMANENT */
  readonly logWriter: LogWriter;
  /** @noRailsEquivalent PERMANENT */
  restart(): Promise<void>;
}

/** @noRailsEquivalent PERMANENT */
export class Plugin {
  /** @noRailsEquivalent PERMANENT */
  static create(name: string, cls: typeof Plugin): void {
    Plugins.register(name, cls);
  }

  /** @noRailsEquivalent PERMANENT */
  start?(launcher: Launcher): unknown;

  /** @noRailsEquivalent PERMANENT */
  inBackground(blk: () => Promise<unknown>): void {
    Plugins.addBackground(blk);
  }
}

/** @noRailsEquivalent PERMANENT */
export class PluginRegistry {
  #plugins: Record<string, typeof Plugin> = {};
  #background: (() => Promise<unknown>)[] = [];

  /** @noRailsEquivalent PERMANENT */
  register(name: string, cls: typeof Plugin): void {
    this.#plugins[name] = cls;
  }

  /** @noRailsEquivalent PERMANENT */
  async find(name: string): Promise<typeof Plugin> {
    name = String(name);
    let cls = this.#plugins[name];
    if (cls !== undefined) return cls;

    const pkg = name.replaceAll("_", "-");
    try {
      await import(`@blazetrails/${pkg}/puma/plugin/${pkg}`);
    } catch {
      throw new UnknownPlugin(`Unable to find plugin: ${name}`);
    }

    cls = this.#plugins[name];
    if (cls !== undefined) return cls;

    throw new UnknownPlugin("file failed to register a plugin");
  }

  /** @noRailsEquivalent PERMANENT */
  addBackground(blk: () => Promise<unknown>): void {
    this.#background.push(blk);
  }

  /** @noRailsEquivalent PERMANENT */
  fireBackground(): Thread[] {
    return this.#background.splice(0).map((b) => new Thread(b));
  }
}

/** @noRailsEquivalent PERMANENT */
export const Plugins = new PluginRegistry();

/** @noRailsEquivalent PERMANENT */
export class PluginLoader {
  #instances: Plugin[] = [];

  /** @noRailsEquivalent PERMANENT */
  async create(name: string): Promise<Plugin> {
    const cls = await Plugins.find(name);
    const plugin = new cls();
    this.#instances.push(plugin);
    return plugin;
  }

  /** @noRailsEquivalent PERMANENT */
  async fireStarts(launcher: Launcher): Promise<void> {
    for (const i of this.#instances) await i.start?.(launcher);
  }
}
