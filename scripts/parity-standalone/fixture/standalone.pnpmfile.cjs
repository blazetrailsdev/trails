function readPackage(pkg) {
  if (/^(typescript-eslint|@typescript-eslint\/.*|ts-api-utils)$/.test(pkg.name)) {
    if (pkg.peerDependencies) delete pkg.peerDependencies.typescript;
    pkg.dependencies = { ...pkg.dependencies, typescript: "6.0.3" };
  }
  return pkg;
}

module.exports = { hooks: { readPackage } };
