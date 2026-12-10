import { classModule } from "./class-module.js";
import { classpaths, TopLevel } from "./classpath.js";
import type { Enumerator } from "./enumerator.js";
import { toEnum } from "./enumerator.js";
import { rbObjMethod } from "./method.js";
import { Hash } from "./hash.js";
import { NotImplementedError } from "./not-implemented-error.js";
import { rbInspect, rbProcCall } from "./object.js";
import { StandardError } from "./standard-error.js";

type Block<T> = (value: T) => unknown;

/** `TSort::Cyclic` (`vendor/ruby/v3.3.11/lib/tsort.rb:128-129`). */
class Cyclic extends StandardError {}

/** @noRailsEquivalent PERMANENT — Ruby stdlib `TSort` (`vendor/ruby/v3.3.11/lib/tsort.rb:124`). */
export class TSort<N = unknown> {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  /** @noRailsEquivalent PERMANENT */
  static VERSION = "0.2.0";

  /** @noRailsEquivalent PERMANENT */
  static Cyclic = Cyclic;

  /**
   * `TSort#tsort` (`vendor/ruby/v3.3.11/lib/tsort.rb:152-156`).
   *
   * @noRailsEquivalent PERMANENT
   */
  tsort(): N[] {
    const eachNode = rbObjMethod(this, "tsortEachNode");
    const eachChild = rbObjMethod(this, "tsortEachChild");
    return TSort.tsort<N>(eachNode, eachChild);
  }

  /**
   * `TSort.tsort` (`vendor/ruby/v3.3.11/lib/tsort.rb:178-180`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static tsort<N>(eachNode: unknown, eachChild: unknown): N[] {
    return TSort.tsortEach<N>(eachNode, eachChild).toA();
  }

  /**
   * `TSort#tsort_each` (`vendor/ruby/v3.3.11/lib/tsort.rb:205-209`).
   *
   * @noRailsEquivalent PERMANENT
   */
  tsortEach(): Enumerator<N>;
  tsortEach(block: Block<N>): null;
  tsortEach(block?: Block<N>): Enumerator<N> | null {
    const eachNode = rbObjMethod(this, "tsortEachNode");
    const eachChild = rbObjMethod(this, "tsortEachChild");
    return TSort.tsortEach<N>(eachNode, eachChild, block as Block<N>);
  }

  /**
   * `TSort.tsort_each` (`vendor/ruby/v3.3.11/lib/tsort.rb:226-236`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static tsortEach<N>(eachNode: unknown, eachChild: unknown): Enumerator<N>;
  static tsortEach<N>(eachNode: unknown, eachChild: unknown, block: Block<N>): null;
  static tsortEach<N>(
    eachNode: unknown,
    eachChild: unknown,
    block?: Block<N>,
  ): Enumerator<N> | null {
    if (!block) return toEnum<N>(TSort, "tsortEach", eachNode, eachChild);

    return TSort.eachStronglyConnectedComponent<N>(eachNode, eachChild, (component) => {
      if (component.length === 1) {
        block(component[0]);
      } else {
        throw new Cyclic(`topological sort failed: ${rbInspect(component)}`);
      }
    });
  }

  /**
   * `TSort#strongly_connected_components` (`vendor/ruby/v3.3.11/lib/tsort.rb:257-261`).
   *
   * @noRailsEquivalent PERMANENT
   */
  stronglyConnectedComponents(): N[][] {
    const eachNode = rbObjMethod(this, "tsortEachNode");
    const eachChild = rbObjMethod(this, "tsortEachChild");
    return TSort.stronglyConnectedComponents<N>(eachNode, eachChild);
  }

  /**
   * `TSort.strongly_connected_components` (`vendor/ruby/v3.3.11/lib/tsort.rb:283-285`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static stronglyConnectedComponents<N>(eachNode: unknown, eachChild: unknown): N[][] {
    return TSort.eachStronglyConnectedComponent<N>(eachNode, eachChild).toA();
  }

  /**
   * `TSort#each_strongly_connected_component` (`vendor/ruby/v3.3.11/lib/tsort.rb:316-320`).
   *
   * @noRailsEquivalent PERMANENT
   */
  eachStronglyConnectedComponent(): Enumerator<N[]>;
  eachStronglyConnectedComponent(block: Block<N[]>): null;
  eachStronglyConnectedComponent(block?: Block<N[]>): Enumerator<N[]> | null {
    const eachNode = rbObjMethod(this, "tsortEachNode");
    const eachChild = rbObjMethod(this, "tsortEachChild");
    return TSort.eachStronglyConnectedComponent<N>(eachNode, eachChild, block as Block<N[]>);
  }

  /**
   * `TSort.each_strongly_connected_component` (`vendor/ruby/v3.3.11/lib/tsort.rb:345-358`).
   *
   * @noRailsEquivalent PERMANENT
   */
  static eachStronglyConnectedComponent<N>(eachNode: unknown, eachChild: unknown): Enumerator<N[]>;
  static eachStronglyConnectedComponent<N>(
    eachNode: unknown,
    eachChild: unknown,
    block: Block<N[]>,
  ): null;
  static eachStronglyConnectedComponent<N>(
    eachNode: unknown,
    eachChild: unknown,
    block?: Block<N[]>,
  ): Enumerator<N[]> | null {
    if (!block) {
      return toEnum<N[]>(TSort, "eachStronglyConnectedComponent", eachNode, eachChild);
    }

    const idMap = new Hash<N, number | null>();
    const stack: N[] = [];
    rbProcCall(eachNode, (node: N) => {
      if (!idMap.isInclude(node)) {
        TSort.eachStronglyConnectedComponentFrom<N>(node, eachChild, idMap, stack, (c) => {
          block(c);
        });
      }
    });
    return null;
  }

  /**
   * `TSort#each_strongly_connected_component_from` (`vendor/ruby/v3.3.11/lib/tsort.rb:386-388`).
   *
   * @noRailsEquivalent PERMANENT
   */
  eachStronglyConnectedComponentFrom(
    node: N,
    idMap: Hash<N, number | null> | Block<N[]> = new Hash(),
    stack: N[] = [],
    block?: Block<N[]>,
  ): unknown {
    return TSort.eachStronglyConnectedComponentFrom<N>(
      node,
      rbObjMethod(this, "tsortEachChild"),
      idMap,
      stack,
      block,
    );
  }

  /**
   * `TSort.each_strongly_connected_component_from`
   * (`vendor/ruby/v3.3.11/lib/tsort.rb:411-438`). Its block is told apart from
   * the optional `id_map` by type (CLAUDE.md "An optional positional before
   * trailing options or a block").
   *
   * @noRailsEquivalent PERMANENT
   */
  static eachStronglyConnectedComponentFrom<N>(
    node: N,
    eachChild: unknown,
    idMap: Hash<N, number | null> | Block<N[]> = new Hash(),
    stack: N[] = [],
    block?: Block<N[]>,
  ): unknown {
    if (typeof idMap === "function") {
      block = idMap;
      idMap = new Hash();
    }
    if (!block) {
      return toEnum<N[]>(
        TSort,
        "eachStronglyConnectedComponentFrom",
        node,
        eachChild,
        idMap,
        stack,
      );
    }

    const ids = idMap;
    let minimumId: number;
    const nodeId = (minimumId = ids.size);
    ids.set(node, nodeId);
    const stackLength = stack.length;
    stack.push(node);
    rbProcCall(eachChild, node, (child: N) => {
      if (ids.isInclude(child)) {
        const childId = ids.get(child);
        if (childId != null && childId < minimumId) minimumId = childId;
      } else {
        const subMinimumId = TSort.eachStronglyConnectedComponentFrom<N>(
          child,
          eachChild,
          ids,
          stack,
          (c) => {
            block(c);
          },
        ) as number;
        if (subMinimumId < minimumId) minimumId = subMinimumId;
      }
    });

    if (nodeId === minimumId) {
      const component = stack.splice(stackLength);
      component.forEach((n) => ids.set(n, null));
      block(component);
    }
    return minimumId;
  }

  /**
   * `TSort#tsort_each_node` (`vendor/ruby/v3.3.11/lib/tsort.rb:444-446`).
   *
   * @noRailsEquivalent PERMANENT
   */
  tsortEachNode(_block: Block<N>): unknown {
    throw new NotImplementedError();
  }

  /**
   * `TSort#tsort_each_child` (`vendor/ruby/v3.3.11/lib/tsort.rb:452-454`).
   *
   * @noRailsEquivalent PERMANENT
   */
  tsortEachChild(_node: N, _block: Block<N>): unknown {
    throw new NotImplementedError();
  }
}

classpaths.set(TSort, { path: "TSort", permanent: true });
classpaths.set(Cyclic, { path: "TSort::Cyclic", permanent: true });
TopLevel.TSort = TSort;
