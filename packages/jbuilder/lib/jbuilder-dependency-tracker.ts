import { partition } from "@blazetrails/ruby-compat/enumerable";

interface Template {
  source: string;
}

interface ViewPath {
  allTemplatePaths(): { prefix: string; toString(): string }[];
}

export class DependencyTracker {
  static EXPLICIT_DEPENDENCY = /# Template Dependency: (\S+)/g;

  static DIRECT_RENDERS = /\w+\.partialBang\(?\s*(['"])([^'"]+)\1/g;

  static INDIRECT_RENDERS = /(?::partial\s*=>|partial:)\s*(['"])([^'"]+)\1/g;

  static call(name: string, template: Template, viewPaths: ViewPath[] | null = null): string[] {
    return new this(name, template, viewPaths).dependencies();
  }

  /** @internal */
  protected name: string;
  /** @internal */
  protected template: Template;
  private _viewPaths: ViewPath[] | null;

  constructor(name: string, template: Template, viewPaths: ViewPath[] | null = null) {
    [this.name, this.template, this._viewPaths] = [name, template, viewPaths];
  }

  dependencies(): string[] {
    return [
      ...this.directDependencies(),
      ...this.indirectDependencies(),
      ...this.explicitDependencies(),
    ];
  }

  private directDependencies(): string[] {
    return [...this.source().matchAll(DependencyTracker.DIRECT_RENDERS)].map((m) => m[2]);
  }

  private indirectDependencies(): string[] {
    return [...this.source().matchAll(DependencyTracker.INDIRECT_RENDERS)].map((m) => m[2]);
  }

  private explicitDependencies(): string[] {
    const dependencies = [
      ...new Set(
        [...this.source().matchAll(DependencyTracker.EXPLICIT_DEPENDENCY)].map((m) => m[1]),
      ),
    ];

    const [wildcards, explicits] = partition(dependencies, (dependency) =>
      dependency.endsWith("/*"),
    );

    return [...new Set([...explicits, ...this.resolveDirectories(wildcards)])];
  }

  private resolveDirectories(wildcardDependencies: string[]): string[] {
    if (!this._viewPaths) return [];
    if (wildcardDependencies.length === 0) return [];

    const prefixes = wildcardDependencies.map((query) => query.slice(0, -2));

    return [...new Set(this._viewPaths.flatMap((viewPath) => viewPath.allTemplatePaths()))]
      .filter((path) => prefixes.includes(path.prefix))
      .map((path) => path.toString())
      .sort();
  }

  private source(): string {
    return this.template.source;
  }
}
