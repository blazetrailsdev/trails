import { autoloadGet } from "../core-ext/kernel.js";
import { File } from "@blazetrails/ruby-compat/file";
import { deleteSuffix } from "@blazetrails/ruby-compat/string/method-table";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { type Pathname } from "@blazetrails/ruby-compat/pathname";
import { _isModule } from "../core-ext/module.js";
import { Cref } from "../cref.js";
import { Error as ZeitwerkError, SetupRequired } from "../error.js";
import type { Loader } from "../loader.js";
import { Registry } from "../registry.js";

export const EagerLoad = {
  async eagerLoad(this: Loader, { force = false }: { force?: boolean } = {}): Promise<void> {
    await this.mutex.synchronize(async () => {
      if (this._eagerLoaded) return;
      if (!this._setup) throw new SetupRequired();

      this.log(() => "eager load start");

      const roots = await this.actualRoots();
      for (const [rootDir, rootNamespace] of Object.entries(roots)) {
        await this.actualEagerLoadDir(rootDir, rootNamespace, { force });
      }

      for (const autoloadedDir of this.autoloadedDirs) {
        Registry.autoloads.unregister(autoloadedDir);
      }
      this.autoloadedDirs.length = 0;

      this._eagerLoaded = true;

      this.log(() => "eager load end");
    });
  },

  async eagerLoadDir(this: Loader, path: string | Pathname): Promise<void> {
    if (!this._setup) throw new SetupRequired();

    path = path.toString();
    const abspath = File.expandPath(path);

    if (!(await this._fs.isDir(abspath))) throw new ZeitwerkError(`${abspath} is not a directory`);

    const paths: [string, string][] = [];

    let rootNamespace: object | null = null;
    const dirs: string[] = [];
    this._fs.walkUp(abspath, (dir) => dirs.push(dir));
    for (const dir of dirs) {
      if (this.isIgnoredPath(dir)) return;
      if (this.eagerLoadExclusions.has(dir)) return;

      rootNamespace = this.roots[dir] ?? null;
      if (rootNamespace != null) break;

      const basename = File.basename(dir);
      if (this._fs.isHidden(basename)) return;

      if (!this.isCollapse(dir)) paths.push([basename, dir]);
    }

    if (rootNamespace == null) throw new ZeitwerkError(`I do not manage ${abspath}`);

    if (this._eagerLoaded) return;

    let namespace: object = rootNamespace;
    for (const [basename, dir] of paths.reverse()) {
      const cname = this.cnameFor(basename, dir);
      const cref = new Cref(namespace, cname);
      if (!cref.isDefined()) return;
      namespace = (await autoloadGet(cref)) as object;
    }

    await this.actualEagerLoadDir(abspath, namespace);
  },

  async eagerLoadNamespace(this: Loader, mod: unknown): Promise<void> {
    if (!this._setup) throw new SetupRequired();

    if (!_isModule(mod)) {
      throw new ZeitwerkError(`${rbInspect(mod)} is not a class or module object`);
    }

    if (this._eagerLoaded) return;

    const modName = this.realModName(mod);
    if (modName == null) return;

    const roots = await this.actualRoots();
    for (const [rootDir, rootNamespace] of Object.entries(roots)) {
      if (Object === mod) {
        await this.actualEagerLoadDir(rootDir, rootNamespace);
      } else if (rootNamespace === Object) {
        await this.eagerLoadChildNamespace(mod, modName, rootDir, rootNamespace);
      } else {
        const rootNamespaceName = this.realModName(rootNamespace)!;
        if (rootNamespaceName.startsWith(`${modName}::`)) {
          await this.actualEagerLoadDir(rootDir, rootNamespace);
        } else if (modName === rootNamespaceName) {
          await this.actualEagerLoadDir(rootDir, rootNamespace);
        } else if (modName.startsWith(`${rootNamespaceName}::`)) {
          await this.eagerLoadChildNamespace(mod, modName, rootDir, rootNamespace);
        }
      }
    }
  },

  async loadFile(this: Loader, path: string | Pathname): Promise<unknown> {
    path = path.toString();
    const abspath = File.expandPath(path);

    if (!(await this._fs._isExist(abspath))) throw new ZeitwerkError(`${abspath} does not exist`);
    if (!this._fs.isJsExtension(abspath)) {
      throw new ZeitwerkError(`${abspath} is not a Ruby file`);
    }
    if (this.isIgnoredPath(abspath)) throw new ZeitwerkError(`${abspath} is ignored`);

    const fileBasename = File.basename(abspath);
    if (this._fs.isHidden(fileBasename)) throw new ZeitwerkError(`${abspath} is ignored`);

    let rootNamespace: object | null = null;
    const paths: [string, string][] = [];

    const dirs: string[] = [];
    this._fs.walkUp(File.dirname(abspath), (dir) => dirs.push(dir));
    for (const dir of dirs) {
      if (this.isIgnoredPath(dir)) throw new ZeitwerkError(`${abspath} is ignored`);

      rootNamespace = this.roots[dir] ?? null;
      if (rootNamespace != null) break;

      const basename = File.basename(dir);
      if (this._fs.isHidden(basename)) throw new ZeitwerkError(`${abspath} is ignored`);

      if (!this.isCollapse(dir)) paths.push([basename, dir]);
    }

    if (rootNamespace == null) throw new ZeitwerkError(`I do not manage ${abspath}`);

    let namespace: object = rootNamespace;
    for (const [basename, dir] of paths.reverse()) {
      const cname = this.cnameFor(basename, dir);
      namespace = (await autoloadGet(new Cref(namespace, cname))) as object;
    }

    if (fileBasename === this._nsfile) {
      return namespace;
    } else if (this.isShadowedFile(abspath)) {
      throw new ZeitwerkError(`${abspath} is shadowed`);
    } else {
      const cname = this.cnameFor(deleteSuffix(fileBasename, File.extname(fileBasename)), abspath);
      return autoloadGet(new Cref(namespace, cname));
    }
  },

  /** @internal */
  async actualEagerLoadDir(
    this: Loader,
    dir: string,
    namespace: object,
    { force = false }: { force?: boolean } = {},
  ): Promise<void> {
    const honourExclusions = !force;
    if (honourExclusions && this.isExcludedFromEagerLoad(dir)) return;

    this.log(() => `eager load directory ${dir} start`);

    const queue: [string, object][] = [[dir, namespace]];
    let next: [string, object] | undefined;
    while ((next = queue.shift()) !== undefined) {
      const currentDir = next[0];
      namespace = next[1];
      await this._fs.ls(currentDir, {}, async (basename, abspath, ftype) => {
        if (honourExclusions && this.eagerLoadExclusions.has(abspath)) return;

        if (ftype === "file") {
          const cref = this.autoloads[abspath];
          if (cref != null) await autoloadGet(cref);
        } else {
          const cname = this.cnameFor(basename, abspath);
          const cref = new Cref(namespace, cname);
          queue.push([abspath, (await autoloadGet(cref)) as object]);
        }
      });
    }

    this.log(() => `eager load directory ${dir} end`);
  },

  /** @internal */
  async eagerLoadChildNamespace(
    this: Loader,
    child: object,
    childName: string,
    rootDir: string,
    rootNamespace: object,
  ): Promise<void> {
    let suffix = childName;
    if (rootNamespace !== Object) {
      const prefix = `${this.realModName(rootNamespace)}::`;
      if (suffix.startsWith(prefix)) suffix = suffix.slice(prefix.length);
    }

    let dirs = [rootDir];
    const nextDirs: string[] = [];

    for (const segment of suffix.split("::")) {
      let dir: string | undefined;
      while ((dir = dirs.shift()) !== undefined) {
        await this._fs.ls(dir, {}, (basename, abspath, ftype) => {
          if (ftype === "directory" && segment === this.cnameFor(basename, abspath)) {
            nextDirs.push(abspath);
          }
        });
      }

      if (nextDirs.length === 0) return;

      dirs = [...nextDirs];
      nextDirs.length = 0;
    }

    for (const dir of dirs) await this.actualEagerLoadDir(dir, child);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => EagerLoad, null, "Zeitwerk::Loader::EagerLoad"]]);
