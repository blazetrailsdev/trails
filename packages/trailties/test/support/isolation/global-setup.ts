export default async function setup(): Promise<void> {
  const { env: ENV } = await import("@blazetrails/ruby-compat/process-adapter");
  if (ENV["ISOLATION_TEST"] != null) return;
  const { Dir } = await import("@blazetrails/ruby-compat/dir");
  const { File } = await import("@blazetrails/ruby-compat/file");
  const { FileUtils } = await import("@blazetrails/ruby-compat/file-utils");
  const { AppGenerator } = await import("../../../lib/generators/trails/app/app-generator.js");
  const { Paths, TRAILS_FRAMEWORK_ROOT } = await import("./paths.js");

  const appTemplatePath = Paths.prototype.appTemplatePath();

  await FileUtils.rmRfAsync(appTemplatePath);
  await FileUtils.mkdirPAsync(appTemplatePath);

  await FileUtils.rmRfAsync(File.join(TRAILS_FRAMEWORK_ROOT, "tmp/isolation-resolve-cache.json"));

  const pwd = Dir.pwd();
  try {
    await new AppGenerator(
      [File.basename(appTemplatePath)],
      { skipInstall: true, quiet: true },
      { destinationRoot: File.dirname(appTemplatePath) },
    ).invokeAll();
  } finally {
    Dir.chdir(pwd);
  }
  await File.writeAsync(
    File.join(appTemplatePath, "config/boot.ts"),
    `import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import "@blazetrails/trailties/all";\n`,
  );

  await File.writeAsync(
    File.join(appTemplatePath, "config/storage.ts"),
    `export default {\n  local: {\n    service: "Disk",\n    root: "storage",\n  },\n  test: {\n    service: "Disk",\n    root: "tmp/storage",\n  },\n};\n`,
  );

  await FileUtils.mkdirPAsync(File.join(appTemplatePath, "app/javascript"));
  await File.writeAsync(File.join(appTemplatePath, "app/javascript/application.js"), "\n");

  const applicationPath = File.join(appTemplatePath, "config/application.ts");
  const contents = await File.readAsync(applicationPath);
  await File.writeAsync(
    applicationPath,
    contents.replace(
      /^await Bundler\.require.*\n/m,
      'import "@blazetrails/activesupport/cache/mem-cache-store";\n',
    ),
  );

  const viteConfigPath = File.join(appTemplatePath, "vite.config.ts");
  const viteConfig = await File.readAsync(viteConfigPath);
  const externalized = viteConfig.replace(
    /^ {2}test: \{\n/m,
    "$&    server: { deps: { external: [/\\/packages\\/[^/]+\\/dist\\//] } },\n",
  );
  if (externalized === viteConfig) throw new Error(`${viteConfigPath} has no \`test\` block`);
  await File.writeAsync(viteConfigPath, externalized);

  await FileUtils.lnSfAsync(
    File.join(TRAILS_FRAMEWORK_ROOT, "packages/trailties/node_modules"),
    File.join(TRAILS_FRAMEWORK_ROOT, "tmp/node_modules"),
  );

  const workspacePath = File.join(appTemplatePath, "pnpm-workspace.yaml");
  const overrides = Object.entries(
    new AppGenerator([appTemplatePath], {}, {}).trailsDevPackages(),
  ).map(([name, path]) => `  ${JSON.stringify(name)}: ${JSON.stringify(`link:${path}`)}\n`);
  await File.writeAsync(
    workspacePath,
    `${await File.readAsync(workspacePath)}overrides:\n${overrides.join("")}`,
  );

  const manifest = JSON.parse(await File.readAsync(File.join(appTemplatePath, "package.json"))) as {
    dependencies?: object;
    devDependencies?: object;
  };
  await FileUtils.mkdirPAsync(File.join(appTemplatePath, "node_modules/@blazetrails"));
  await FileUtils.mkdirPAsync(File.join(appTemplatePath, "node_modules/.bin"));
  for (const bin of Dir.children(File.join(TRAILS_FRAMEWORK_ROOT, "node_modules/.bin"))) {
    await FileUtils.lnSfAsync(
      File.join(TRAILS_FRAMEWORK_ROOT, "node_modules/.bin", bin),
      File.join(appTemplatePath, "node_modules/.bin", bin),
    );
  }
  for (const name of Object.keys({ ...manifest.dependencies, ...manifest.devDependencies })) {
    const target = name.startsWith("@blazetrails/")
      ? File.join(TRAILS_FRAMEWORK_ROOT, "packages", name.slice("@blazetrails/".length))
      : name === "playwright"
        ? File.join(TRAILS_FRAMEWORK_ROOT, "packages/actionpack/node_modules", name)
        : File.join(TRAILS_FRAMEWORK_ROOT, "node_modules", name);
    if (!File.isExist(target)) continue;
    await FileUtils.mkdirPAsync(File.dirname(File.join(appTemplatePath, "node_modules", name)));
    await FileUtils.lnSfAsync(target, File.join(appTemplatePath, "node_modules", name));
  }
}
