import { ArgumentError } from "@blazetrails/activemodel";
import { wrap } from "@blazetrails/activesupport";
import { groupBy } from "@blazetrails/ruby-compat/enumerable";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { rbCheckArrayType, rbFArray, uniq } from "@blazetrails/ruby-compat/array";
import { rbObjClassname, rtest, toSym } from "@blazetrails/ruby-compat/object";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import { Deprecation } from "../deprecation.js";
import type { Base } from "../../base.js";
import type { Relation } from "../../relation.js";
import type {
  AbstractReflection,
  AssociationReflection,
  ThroughReflection,
} from "../../reflection.js";
import { Association } from "./association.js";
import { ThroughAssociation } from "./through-association.js";

export interface BranchOptions {
  association: string | null;
  children: any;
  parent: Branch | null;
  associateByDefault: boolean;
  scope: any;
}

export class Branch {
  readonly association: string | null;
  readonly children: Branch[];
  readonly parent: Branch | null;
  readonly scope: any;
  readonly associateByDefault: boolean;

  private _preloadedRecords: Base[] | Relation<Base> | undefined;
  private _loaders: Association[] | null;
  private _polymorphic: boolean | undefined;

  constructor({ association, children, parent, associateByDefault, scope }: BranchOptions) {
    if (rtest(association)) {
      try {
        this.association = symbolToS(toSym(association));
      } catch (error) {
        if (error instanceof NoMethodError) {
          throw new ArgumentError(
            `Association names must be Symbol or String, got: ${rbObjClassname(association)}`,
          );
        }
        throw error;
      }
    } else {
      this.association = null;
    }
    this.parent = parent;
    this.scope = scope;
    this.associateByDefault = associateByDefault;

    this.children = this.buildChildren(children);
    this._loaders = null;
  }

  setPreloadedRecords(records: Base[] | Relation<Base>): void {
    this._preloadedRecords = records;
  }

  async preloadedRecords(): Promise<Base[]> {
    this._preloadedRecords ??= await (async () => {
      const preloadedRecords: Base[][] = [];
      for (const loader of await this.loaders()) {
        preloadedRecords.push(await loader.preloadedRecords());
      }
      return preloadedRecords.flat();
    })();
    return this._preloadedRecords;
  }

  async futureClasses(): Promise<(typeof Base)[]> {
    const immediate = await this.immediateFutureClasses();
    const childClasses: (typeof Base)[] = [];
    for (const child of this.children) {
      childClasses.push(...(await child.futureClasses()));
    }
    const seen = new Set<typeof Base>();
    return [...immediate, ...childClasses].filter((k) => {
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  async immediateFutureClasses(): Promise<(typeof Base)[]> {
    if (this.parent!.isDone()) {
      const futureClasses: (typeof Base)[][] = [];
      for (const loader of await this.loaders()) futureClasses.push(await loader.futureClasses());
      return uniq(futureClasses.flat());
    } else {
      return uniq(
        (await this.likelyReflections())
          .filter((reflection) => !reflection.isPolymorphic())
          .flatMap((reflection) => reflection.chain.map((r: AbstractReflection) => r.klass)),
      );
    }
  }

  async targetClasses(): Promise<(typeof Base)[]> {
    if (this.isDone()) {
      const seen = new Set<typeof Base>();
      return (await this.preloadedRecords())
        .map((r) => r.constructor)
        .filter((k) => {
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
    }

    if (this.parent!.isDone()) {
      const seen = new Set<typeof Base>();
      return (await this.loaders())
        .map((l) => l.klass)
        .filter((k) => {
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
    }

    const seen = new Set<typeof Base>();
    return (await this.likelyReflections())
      .filter((r) => !r.isPolymorphic())
      .map((r) => r.klass)
      .filter((k) => {
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  }

  async likelyReflections(): Promise<AbstractReflection[]> {
    const parentClasses = await this.parent!.targetClasses();
    const result: AbstractReflection[] = [];
    for (const parentKlass of parentClasses) {
      const refl = parentKlass._reflectOnAssociation(this.association!);
      if (refl) result.push(refl);
    }
    return result;
  }

  isRoot(): boolean {
    return this.parent === null;
  }

  async sourceRecords(): Promise<Base[]> {
    return this.parent!.preloadedRecords();
  }

  isDone(): boolean {
    return this.isRoot() || (this._loaders != null && this._loaders.every((l) => l.isRun()));
  }

  async runnableLoaders(): Promise<Association[]> {
    const runnableLoaders: Association[][] = [];
    for (const loader of await this.loaders()) runnableLoaders.push(await loader.runnableLoaders());
    return runnableLoaders.flat().filter((l) => !l.isRun());
  }

  async groupedRecords(): Promise<Map<AssociationReflection | ThroughReflection, Base[]>> {
    const h = new Map<AssociationReflection | ThroughReflection, Base[]>();
    const polymorphicParent = !this.isRoot() && (await this.parent!.isPolymorphic());

    for (const record of await this.sourceRecords()) {
      const reflection = record.constructor._reflectOnAssociation(this.association!);

      if ((polymorphicParent && !reflection) || !record.association(this.association!).klass) {
        continue;
      }

      (h.get(reflection!) ?? h.set(reflection!, []).get(reflection!)!).push(record);
    }
    return h;
  }

  preloadersForReflection(
    reflection: AssociationReflection | ThroughReflection,
    reflectionRecords: Base[],
  ): Association[] {
    return [
      ...groupBy(reflectionRecords, (record) => {
        const klass: typeof Base = record.association(this.association!).klass;

        let reflectionScope: any;
        if (reflection.scope != null && reflection.scope.length !== 0) {
          reflectionScope = reflection
            .joinScopes(klass.arelTable, klass.predicateBuilder, klass, record)
            .reduce((memo: any, scope: any) => memo.mergeBang(scope));
        }

        return [klass, reflectionScope] as const;
      }),
    ].map(
      ([[rhsKlass, reflectionScope], rs]) =>
        new (this.preloaderFor(reflection))(
          rhsKlass,
          rs,
          reflection,
          this.scope,
          reflectionScope,
          this.associateByDefault,
        ),
    );
  }

  async isPolymorphic(): Promise<boolean> {
    if (this.isRoot()) return false;
    if (this._polymorphic !== undefined) return this._polymorphic;

    this._polymorphic = (await this.sourceRecords()).some((record) => {
      const reflection = record.constructor._reflectOnAssociation(this.association!);
      return reflection != null && reflection.isPolymorphic();
    });
    return this._polymorphic;
  }

  async loaders(): Promise<Association[]> {
    return (this._loaders ??= [...(await this.groupedRecords())].flatMap(
      ([reflection, reflectionRecords]) => {
        Deprecation.guard(reflection, () => "referenced in query to preload records");
        return this.preloadersForReflection(reflection, reflectionRecords);
      },
    ));
  }

  /** @inventedArm rbCheckArrayType — PERMANENT */
  private buildChildren(children: unknown): Branch[] {
    return wrap(children).flatMap((association) =>
      rbFArray(association).flatMap((args) => {
        const [parent, child] = rbCheckArrayType(args) ?? [args];
        return new Branch({
          parent: this,
          association: parent as string,
          children: child,
          associateByDefault: this.associateByDefault,
          scope: this.scope,
        });
      }),
    );
  }

  private preloaderFor(
    reflection: AssociationReflection | ThroughReflection,
  ): typeof Association | typeof ThroughAssociation {
    if (reflection.options.through != null) {
      return ThroughAssociation;
    } else {
      return Association;
    }
  }
}
