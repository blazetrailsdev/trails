import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { block } from "@blazetrails/ruby-compat/hash";
import { rbClassNewInstance } from "@blazetrails/ruby-compat/include";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbInspect, rbObjId } from "@blazetrails/ruby-compat/object";
import { ObjectSpace } from "@blazetrails/ruby-compat/object-space";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { rbStrStartWith } from "@blazetrails/ruby-compat/string/sub";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { Listen, type Listener } from "@blazetrails/listen";
import { AtomicBoolean } from "@blazetrails/ruby-compat/concurrent/atomic-boolean";
import { ForkTracker } from "./fork-tracker.js";
import { transformKeysBang } from "./hash-utils.js";

export class EventedFileUpdateChecker<R = unknown> {
  private _block: () => R;
  private _core: EventedFileUpdateChecker.Core;

  /** @internal */
  protected constructor(block: () => R, core: EventedFileUpdateChecker.Core) {
    this._block = block;
    this._core = core;
    ObjectSpace.defineFinalizer(this, this._core.finalizer());
  }

  static async new<R>(
    files: string[],
    dirs: Record<string, string | string[]> = {},
    block?: () => R,
  ): Promise<EventedFileUpdateChecker<R>> {
    if (!block) {
      throw new ArgumentError("A block is required to initialize an EventedFileUpdateChecker");
    }

    const core = await EventedFileUpdateChecker.Core.new(files, dirs);
    return rbClassNewInstance(this, block, core) as EventedFileUpdateChecker<R>;
  }

  inspect(): string {
    return `#<ActiveSupport::EventedFileUpdateChecker:${rbObjId(this)} @files=${rbInspect([...this._core.files.values()])}`;
  }

  async isUpdated(): Promise<boolean> {
    if (this._core.isRestart()) {
      await this._core.threadSafely((core) => core.restart());
      this._core.updated.makeTrue();
    }

    return this._core.updated.isTrue();
  }

  async execute(): Promise<Awaited<R>> {
    this._core.updated.makeFalse();
    return await this._block();
  }

  async executeIfUpdated(block?: () => unknown): Promise<true | null> {
    if (await this.isUpdated()) {
      if (block) await block();
      await this.execute();
      return true;
    }
    return null;
  }
}

export namespace EventedFileUpdateChecker {
  export class Core {
    readonly updated: AtomicBoolean;
    readonly files: Map<string, Pathname>;
    private dirs: Map<string, Set<string>>;
    private _commonPath: Pathname | null;
    private _dtw: Pathname[];
    private _missing: Pathname[];
    private _mutex: Mutex;
    private _listener: Listener | null = null;
    private afterFork!: () => unknown;

    /** @internal */
    protected constructor(files: string[], dirs: Record<string, string | string[]>) {
      const gemPaths = Gem.path;
      const expanded = files
        .map((f) => new Pathname(f).expandPath())
        .filter((f) => !rbStrStartWith(f.toString(), ...gemPaths));
      this.files = new Map(expanded.map((f) => [f.toString(), f]));

      this.dirs = new Map();
      for (const [dir, exts] of Object.entries(dirs)) {
        if (rbStrStartWith(dir, ...gemPaths)) continue;
        const key = new Pathname(dir).expandPath();
        this.dirs.set(
          key.toString(),
          new Set([exts].flat().map((ext) => ext.toString().replace(/^\.?/, "."))),
        );
      }

      this._commonPath = this.commonPath([...this.dirs.keys()].map((dir) => new Pathname(dir)));

      this._dtw = this.directoriesToWatch();
      this._missing = [];

      this.updated = new AtomicBoolean(false);
      this._mutex = new Mutex();
    }

    static async new(files: string[], dirs: Record<string, string | string[]>): Promise<Core> {
      const core = rbClassNewInstance(this, files, dirs) as Core;
      await core.start();
      core.afterFork = ForkTracker.afterFork(() => new Thread(() => core.start()));
      return core;
    }

    finalizer(): () => void {
      return () => {
        new Thread(() => this.stop());
        ForkTracker.unregister(this.afterFork);
      };
    }

    async threadSafely<T>(block: (core: this) => Promise<T>): Promise<T> {
      return this._mutex.synchronize(() => block(this));
    }

    async start(): Promise<void> {
      this.normalizeDirsBang();
      const all = [...this._dtw, ...this._missing];
      this._dtw = all.filter((dir) => dir.isExist());
      this._missing = all.filter((dir) => !dir.isExist());
      this._listener =
        this._dtw.length > 0
          ? Listen.to(...this._dtw.map(String), block(this.changed.bind(this)))
          : null;
      await this._listener?.start();
    }

    async stop(): Promise<void> {
      await this._listener?.stop();
    }

    async restart(): Promise<void> {
      await this.stop();
      await this.start();
    }

    isRestart(): boolean {
      return this._missing.some((dir) => dir.isExist());
    }

    normalizeDirsBang(): void {
      transformKeysBang(this.dirs, (key) => {
        const dir = new Pathname(key);
        return (dir.isExist() ? dir.realpath() : dir).toString();
      });
    }

    changed(modified: string[], added: string[], removed: string[]): void {
      if (!this.updated.isTrue()) {
        if ([...modified, ...added, ...removed].some((f) => this.isWatching(f))) {
          this.updated.makeTrue();
        }
      }
    }

    isWatching(file: string | Pathname): boolean {
      file = new Pathname(file.toString());

      if (this.files.has(file.toString())) {
        return true;
      } else if (File.isDirectory(file.toString())) {
        return false;
      } else {
        const ext = file.extname();

        for (const dir of file.dirname().ascend()) {
          const matching = this.dirs.get(dir.toString());

          if (matching && (matching.size === 0 || matching.has(ext))) {
            return true;
          } else if (dir.equals(this._commonPath) || dir.isRoot()) {
            return false;
          }
        }
        return false;
      }
    }

    directoriesToWatch(): Pathname[] {
      const dtw = new Map<string, Pathname>();
      for (const dir of [
        ...[...this.dirs.keys()].map((dir) => new Pathname(dir)),
        ...[...this.files.values()].map((file) => file.dirname()),
      ]) {
        if (!dtw.has(dir.toString())) dtw.set(dir.toString(), dir);
      }
      const accountedFor = new Set([
        ...dtw.keys(),
        ...Gem.path.map((path) => new Pathname(path).toString()),
      ]);
      return [...dtw.values()].filter(
        (dir) => ![...dir.ascend()].slice(1).some((parent) => accountedFor.has(parent.toString())),
      );
    }

    commonPath(paths: Pathname[]): Pathname | null {
      if (paths.length === 0) return null;
      return (
        paths
          .map((path) => [...path.ascend()])
          .reduce((a, b) => a.filter((dir) => b.some((other) => other.equals(dir))))[0] ?? null
      );
    }
  }
}
