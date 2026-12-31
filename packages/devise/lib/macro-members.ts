/** @noRailsEquivalent PERMANENT */
export function membersOf(
  modules: readonly unknown[],
  classMethods: Readonly<Record<string, readonly string[]>>,
  imports: readonly string[] = [],
) {
  const included = Object.keys(classMethods)
    .filter((module) => modules.includes(module))
    .map((module) => ({
      name: `Devise.Models.${module[0].toUpperCase()}${module.slice(1)}`,
      methods: classMethods[module],
    }));
  return {
    interfaces: included.map(({ name }) => ({ from: "@blazetrails/devise", name })),
    members: included.flatMap(({ name, methods }) =>
      methods.map((method) => ({
        name: method,
        type: `import("@blazetrails/devise").${name}.ClassMethods["${method}"]`,
        static: true,
      })),
    ),
    imports: included.length > 0 ? imports : [],
  };
}
