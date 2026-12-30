import { kernelRand, kernelSrand } from "@blazetrails/ruby-compat/kernel-rand";
import { rbInspect, rtest } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { describe, expect, it } from "vitest";
import type { Expression } from "../../lib/expression.js";
import type { Constant } from "../../lib/expression/constant.js";
import { Flipper } from "../../lib/flipper.js";

type Tree = Record<string, unknown[]>;

const describedClass = Flipper.Expression;

describe("Flipper::Expression", () => {
  const SEED = Number(env["FUZZ_SEED"] ?? 20260728);
  const TREES = Number(env["FUZZ_TREES"] ?? 1500);

  const PLANS = ["basic", "pro", "enterprise"];

  const CONTEXTS = PLANS.flatMap((plan) =>
    [0, 10, 20, 30, 40, 50].map((age) => ({ properties: { plan, age } })),
  );

  const rand = (max: number) => Number(kernelRand(max));

  function randomLeaf(): Tree {
    switch (rand(4)) {
      case 0:
        return { Equal: [{ Property: ["plan"] }, PLANS[rand(3)]] };
      case 1:
        return { NotEqual: [{ Property: ["plan"] }, PLANS[rand(3)]] };
      case 2:
        return { GreaterThan: [{ Property: ["age"] }, rand(50)] };
      default:
        return { LessThan: [{ Property: ["age"] }, rand(50)] };
    }
  }

  function randomTree(depth: number): Tree {
    if (depth <= 0 || kernelRand() < 0.25) return randomLeaf();

    const operator = kernelRand() < 0.5 ? "Any" : "All";
    const children = Array.from({ length: rand(4) }, () => randomTree(depth - 1));
    const tree: Tree = { [operator]: children };

    if (kernelRand() < 0.05) {
      const other = operator === "Any" ? "All" : "Any";
      tree[other] = Array.from({ length: rand(3) }, () => randomTree(depth - 1));
    }

    return tree;
  }

  async function evaluateAll(expression: Expression | Constant): Promise<boolean[]> {
    const values: boolean[] = [];
    for (const context of CONTEXTS) values.push(rtest(await expression.evaluate(context)));
    return values;
  }

  function survivingEmptyGroups(
    expression: Expression | Constant,
    parent: Expression | null = null,
  ): [Expression, Expression | null][] {
    if (!(expression instanceof describedClass)) return [];

    const found: [Expression, Expression | null][] =
      expression.isGroup() && expression.args.length === 0 ? [[expression, parent]] : [];
    return [...found, ...expression.args.flatMap((arg) => survivingEmptyGroups(arg, expression))];
  }

  /* eslint-disable vitest/no-conditional-expect -- expression_pruning_property_spec.rb branches on each random tree */
  it("prunes without ever broadening the expression", async () => {
    kernelSrand(SEED);

    for (let i = 0; i < TREES; i++) {
      const tree = randomTree(4);
      const expression = describedClass.build(tree) as Expression;
      const failure = `seed=${SEED} tree=${rbInspect(tree)}`;

      const values = await evaluateAll(expression);
      const pruned = expression.pruneEmptyGroups();

      if (expression.isAlwaysTrue()) {
        expect(values, `${failure} always_true? but not always true`).toSatisfy(
          (values: unknown[]) => values.every((value) => value === true),
        );
      }

      if (!expression.isEmptyGroups()) {
        expect(pruned, `${failure} pruning changed a clean expression`).toEqualRuby(expression);
        continue;
      }

      if (pruned == null) {
        expect(
          new Set(values).size,
          `${failure} pruned to nil but original is not constant`,
        ).toEqual(1);
      } else {
        const after = await evaluateAll(pruned);
        after.forEach((value, index) => {
          expect(value && !values[index], `${failure} pruning broadened the expression`).toBe(
            false,
          );
        });

        for (const [group, parent] of survivingEmptyGroups(pruned)) {
          expect(
            group.isAny() && parent?.isAll(),
            `${failure} retained a removable empty group`,
          ).toBe(true);
        }
      }
    }
  }, 30_000);
  /* eslint-enable vitest/no-conditional-expect */
});
