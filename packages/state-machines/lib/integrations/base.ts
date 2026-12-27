import { extend, included, rbClassInheritedP } from "@blazetrails/ruby-compat/include";
import { kebabCase, rbModName } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export interface IntegrationModule {
  readonly defaults?: Record<string, unknown> | null;
  integrationName(): string;
  matchingAncestors(): readonly object[];
  matches(klass: object): boolean;
  matchesAncestors(ancestors: readonly object[]): boolean;
  integrationOptions(): readonly string[];
}

export const ClassMethods = {
  get defaults(): Record<string, unknown> | null {
    return (this as { _defaults?: Record<string, unknown> })._defaults ?? null;
  },

  integrationName(this: IntegrationModule & { _integrationName?: string }): string {
    if (Object.hasOwn(this, "_integrationName")) return this._integrationName!;

    const name = rbModName(this)!.split("::").at(-1)!;
    return (this._integrationName = kebabCase(name));
  },

  matchingAncestors(): readonly object[] {
    return [];
  },

  matches(this: IntegrationModule, klass: object): boolean {
    return this.matchingAncestors().some((ancestor) => rbClassInheritedP(klass, ancestor));
  },

  matchesAncestors(this: IntegrationModule, ancestors: readonly object[]): boolean {
    return ancestors.some((ancestor) => this.matchingAncestors().includes(ancestor));
  },

  integrationOptions(): readonly string[] {
    return [];
  },
};

export const Base = {
  [included](base: object): void {
    extend(base, ClassMethods);
  },
};
