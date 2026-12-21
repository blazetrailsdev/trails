import { access } from "node:fs/promises";

const packagesUrl = new URL("../../../", import.meta.url);

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@blazetrails/")) {
    const [name, ...rest] = specifier.slice("@blazetrails/".length).split("/");
    const source = new URL(
      rest.length > 0 ? `${name}/lib/${rest.join("/")}.ts` : `${name}/lib/index.ts`,
      packagesUrl,
    );
    const hasSource = await access(source).then(
      () => true,
      () => false,
    );
    if (hasSource) return nextResolve(source.href, context);
  }
  return nextResolve(specifier, context);
}
