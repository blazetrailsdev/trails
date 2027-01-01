const CONSTANT = Symbol.for("@blazetrails/constant");
const DISCARD = "@blazetrails/discard";
const MODEL = /^@blazetrails\/discard(\/[\w-]+(\.js)?)?#(Discard\.)?Model$/;

const CLASS_METHODS = ["discardAll", "discardAllBang", "undiscardAll", "undiscardAllBang"] as const;

const MODEL_STATICS = [
  "discardColumn",
  "beforeDiscard",
  "aroundDiscard",
  "afterDiscard",
  "beforeUndiscard",
  "aroundUndiscard",
  "afterUndiscard",
] as const;

interface MacroModel {
  readonly calls: readonly (readonly unknown[])[];
  readonly partialCalls: readonly (readonly unknown[])[];
}

/** @noRailsEquivalent PERMANENT */
export function include(args: readonly unknown[], { calls, partialCalls }: MacroModel) {
  const [module] = partialCalls[calls.indexOf(args)];
  if (!MODEL.test(Object(module)[CONSTANT])) return {};
  return {
    interfaces: [{ from: DISCARD, name: "Model", included: true }],
    members: [
      { name: "discardColumn", type: "string" },
      { name: "isDiscardColumn", type: "() => boolean" },
      { name: "isDiscardColumn", type: "() => boolean", static: true },
      ...CLASS_METHODS.map((name) => ({
        name,
        type: "<T>(this: { prototype: T }) => Promise<T[]>",
        static: true,
      })),
      ...MODEL_STATICS.map((name) => ({
        name,
        type: `typeof import("${DISCARD}").Model.${name}`,
        static: true,
      })),
    ],
    scopes: ["kept", "undiscarded", "discarded", "withDiscarded"],
  };
}
