/** @internal */
export class PartialFilter {
  /** @internal */
  private _only: Set<string>;
  /** @internal */
  private _except: Set<string>;
  /** @internal */
  private _onlyParents: Set<string>;
  /** @internal */
  private _parents: Set<string>;

  static build(only: string[], except: string[]): PartialFilter | null {
    return !(only.length === 0 && except.length === 0) ? new this(only, except) : null;
  }

  constructor(only: string[], except: string[]) {
    this._only = new Set(only);
    this._except = new Set(except);
    this._onlyParents = this.parentsOf(this._only);
    this._parents = new Set([...this._onlyParents, ...this.parentsOf(this._except)]);
  }

  isSelected(path: string): boolean {
    if (this.isCovers(this._except, path)) return false;

    return this._only.size === 0 || this._onlyParents.has(path) || this.isCovers(this._only, path);
  }

  isNamesChildren(path: string): boolean {
    return this._parents.has(path);
  }

  /** @internal */
  private parentsOf(paths: Set<string>): Set<string> {
    const parents = new Set<string>();
    for (const path of paths) {
      for (const parent of this.eachParent(path)) parents.add(parent);
    }
    return parents;
  }

  /** @internal */
  private isCovers(paths: Set<string>, path: string): boolean {
    if (paths.size === 0) return false;
    if (paths.has(path)) return true;

    for (const parent of this.eachParent(path)) if (paths.has(parent)) return true;
    return false;
  }

  /** @internal */
  private *eachParent(path: string): Generator<string> {
    let dot: number;
    while ((dot = path.lastIndexOf(".")) !== -1) {
      path = path.slice(0, dot);
      yield path;
    }
  }
}
