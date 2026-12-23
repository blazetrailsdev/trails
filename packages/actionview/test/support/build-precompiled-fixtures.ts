import { buildUnlessUnchanged, compilerInputs } from "./precompiled-fixtures-stamp.js";

const at = (path: string) => decodeURIComponent(new URL(path, import.meta.url).pathname);

const roots = [
  at("../../test-fixtures/precompiled"),
  at("../../../actionpack/test/fixtures/precompiled"),
];

export default async function setup(): Promise<void> {
  await buildUnlessUnchanged({
    inputs: [
      ...roots.map((root) => `${root}/app`),
      at("./build-precompiled-fixtures.ts"),
      at("./precompiled-fixtures-stamp.ts"),
      ...(await compilerInputs(at("../../.."))),
    ],
    outputs: roots.map((root) => `${root}/.trails`),
    stamp: at("../../../../node_modules/.cache/precompiled-fixtures/stamp"),
    build: async () => {
      const { buildViews } = await import("@blazetrails/trails-tsc");
      for (const root of roots) await buildViews({ cwd: root });
    },
  });
}
