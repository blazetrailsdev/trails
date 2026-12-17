import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { FileUpdateChecker, runLoadHooks, TopLevel } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import {
  compiledFilesIn,
  loadIseqEval,
  rbFLoad,
  resolveTsThenJs,
} from "@blazetrails/ruby-compat/load";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { DrawCallback } from "@blazetrails/actionpack";

export interface RouteSetLike {
  disableClearAndFinalize?: boolean;
  clearBang(): void;
  finalizeBang(): void;
  eagerLoadBang(): void;
  draw(block: DrawCallback): void;
  drawPaths: Array<string | Pathname>;
}

type FileWatcher = new (
  files: string[],
  dirs: Record<string, string[]>,
  block: () => void,
) => FileUpdateChecker<void>;

export class RoutesReloader {
  paths: string[];
  routeSets: RouteSetLike[];
  externalRoutes: Array<string | Pathname>;
  eagerLoad: boolean;
  runOnceAfterLoadPaths: (() => void) | null = null;
  /** @internal */
  private _loadState: "loading" | "loaded" | null;
  /** @internal */
  private _loadLock: Monitor;
  /** @internal */
  private _fileWatcher: FileWatcher;
  private _updater?: FileUpdateChecker<void>;
  /** @internal */
  private _drawn: [RouteSetLike, DrawCallback][] | null = null;
  /** @internal */
  private _prefetching?: Promise<void>;

  constructor({
    fileWatcher = FileUpdateChecker as FileWatcher,
  }: { fileWatcher?: FileWatcher } = {}) {
    this.paths = [];
    this.routeSets = [];
    this.externalRoutes = [];
    this.eagerLoad = false;
    this._loadState = null;
    this._loadLock = new Monitor();
    this._fileWatcher = fileWatcher;
  }

  get loaded(): boolean {
    return this._loadState === "loaded";
  }

  async executeIfUpdated(block?: () => Promise<void> | void): Promise<boolean> {
    if (this.isUpdated()) await this.prefetchBang();
    return this.updater().executeIfUpdated(block);
  }

  isUpdated(): boolean {
    return this.updater().isUpdated();
  }

  reloadBang(): void {
    return this._loadLock.synchronize(() => {
      const previousState = this._loadState;
      this._loadState = "loading";
      try {
        this.clearBang();
        this.loadPaths();
        this.finalizeBang();
        if (this.eagerLoad) for (const s of this.routeSets) s.eagerLoadBang();
      } finally {
        this._loadState = previousState;
        this.revert();
      }
    }) as void;
  }

  execute(): void {
    return this._loadLock.synchronize(() => {
      this.updater().execute();
      this._loadState ??= "loaded";
    }) as void;
  }

  executeUnlessLoaded(): boolean {
    if (this._loadState === "loaded") return false;

    return this._loadLock.synchronize(() => {
      if (this._loadState === "loaded") return true;

      if (this._loadState === "loading") return false;

      this._loadState = "loading";
      try {
        this.execute();
        runLoadHooks("after_routes_loaded", TopLevel.Trails!.application);
        this._loadState = "loaded";
        return true;
      } finally {
        if (this._loadState === "loading") this._loadState = null;
      }
    }) as boolean;
  }

  /** @noRailsEquivalent PERMANENT */
  async prefetchBang(): Promise<void> {
    const previous = this._prefetching;
    const current = Promise.allSettled([previous]).then(() => this._prefetch());
    this._prefetching = current;
    try {
      await current;
    } finally {
      if (this._prefetching === current) this._prefetching = undefined;
    }
  }

  /** @internal */
  private async _prefetch(): Promise<void> {
    const drawn: [RouteSetLike, DrawCallback][] = [];
    const own = this.routeSets.map((routes) => Object.getOwnPropertyDescriptor(routes, "draw"));
    for (const routes of this.routeSets) {
      Object.defineProperty(routes, "draw", {
        value: (block: DrawCallback) => void drawn.push([routes, block]),
        configurable: true,
        writable: true,
      });
    }
    try {
      for (const path of this.paths) await rbFLoad(path);
      for (const routes of this.routeSets) {
        for (const dir of routes.drawPaths) {
          const files = new Set([
            ...(await Dir.globAsync(`${dir}/**/*.{ts,js}`))
              .filter((f) => !f.endsWith(".d.ts"))
              .map((f) => resolveTsThenJs(f.replace(/\.js$/, ".ts"))),
            ...compiledFilesIn(`${dir}`),
          ]);
          for (const file of files) await loadIseqEval(file, true);
        }
      }
    } catch (error) {
      this._drawn = null;
      throw error;
    } finally {
      this.routeSets.forEach((routes, i) => {
        const descriptor = own[i];
        if (descriptor) Object.defineProperty(routes, "draw", descriptor);
        else delete (routes as Partial<RouteSetLike>).draw;
      });
    }
    this._drawn = drawn;
  }

  /** @internal */
  private updater(): FileUpdateChecker<void> {
    return (this._updater ??= (() => {
      const dirs = this.externalRoutes.reduce<Record<string, string[]>>((hash, dir) => {
        hash[String(dir)] = ["ts"];
        return hash;
      }, {});

      return new this._fileWatcher(this.paths, dirs, () => this.reloadBang());
    })());
  }

  /** @internal */
  private clearBang(): void {
    for (const routes of this.routeSets) {
      routes.disableClearAndFinalize = true;
      routes.clearBang();
    }
  }

  /**
   * @internal
   * @inventedArm throw — PERMANENT
   * @missingRailsCall load — PERMANENT
   */
  private loadPaths(): void {
    if (this._drawn === null && this.paths.length > 0) {
      throw new RuntimeError("routes files were not prefetched");
    }
    for (const [routes, block] of this._drawn ?? []) routes.draw(block);
    this.runAfterLoadPathsCallback();
  }

  /** @internal */
  private runAfterLoadPathsCallback(): void {
    if (this.runOnceAfterLoadPaths) {
      this.runOnceAfterLoadPaths();
      this.runOnceAfterLoadPaths = null;
    }
  }

  /** @internal */
  private finalizeBang(): void {
    for (const s of this.routeSets) s.finalizeBang();
  }

  /** @internal */
  private revert(): void {
    for (const routes of this.routeSets) {
      routes.disableClearAndFinalize = false;
    }
  }
}
