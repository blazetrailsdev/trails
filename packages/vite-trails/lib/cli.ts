import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { defineModule, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbFRequireFile } from "@blazetrails/ruby-compat/load";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { stderr as $stderr } from "@blazetrails/ruby-compat/process-adapter";
import { prepend } from "@blazetrails/ruby-compat/include";
import type { Config } from "@blazetrails/vite-assets/config.js";
import { ViteAssets } from "@blazetrails/vite-assets";
import { CLI as ViteAssetsCLI } from "@blazetrails/vite-assets/cli.js";
import { ViteTrails } from "./vite-trails.js";

type Path = Pathname | string;

interface InstallHost {
  config(): Config;
  root(): Promise<Pathname>;
  cp(source: Path, destination: Path): Promise<void>;
  appendUnlessPresent(path: Path, contents: string, options: { pattern: string }): Promise<void>;
  injectLineAfter(path: Path, target: string, contents: string): Promise<void>;
  injectLineBefore(path: Path, target: string, contents: string): Promise<void>;
  replaceFirstLine(path: Path, target: string, replacement: string): Promise<void>;
  say(...args: unknown[]): void;
  setupContentSecurityPolicy(cspFile: Pathname): Promise<void>;
  setupTypes(application: string): Promise<void>;
  setupViteConfig(viteConfig: string): Promise<void>;
}

async function call(this: object, options: Record<string, unknown>): Promise<unknown> {
  await (this as { ensureTrailsInit(): Promise<void> }).ensureTrailsInit();
  return rbCallSuper(this, call, options);
}

/** @internal */
async function ensureTrailsInit(): Promise<void> {
  try {
    await rbFRequireFile(File.expandPath("config/environment", Dir.pwd()));
  } catch (error) {
    $stderr.write(
      `Unable to initialize Trails application before Vite build:\n\n\t${(error as Error).message}\n\n`,
    );
  }
}

const Build = defineModule({ call }, {}, { ensureTrailsInit });

/** @noRailsEquivalent PERMANENT */
const Dev = defineModule(
  {
    async call(this: object, options: { mode: string }): Promise<unknown> {
      ViteAssets.env()["VITE_RUBY_MODE"] = options.mode;
      await (this as { ensureTrailsInit(): Promise<void> }).ensureTrailsInit();
      return rbCallSuper(this, Dev.call, options);
    },
  },
  {},
  {
    async ensureTrailsInit(): Promise<void> {
      try {
        await rbFRequireFile(File.expandPath("config/environment", Dir.pwd()));
      } catch (error) {
        $stderr.write(
          `Unable to initialize Trails application before Vite dev:\n\n\t${(error as Error).message}\n\n`,
        );
      }
    },
  },
);

const TRAILS_TEMPLATES = new Pathname(
  decodeURIComponent(new URL("../templates", import.meta.url).pathname),
);

async function setupAppFiles(this: InstallHost): Promise<void> {
  const config = this.config();
  const root = await this.root();
  await this.cp(Install.TRAILS_TEMPLATES.join("config/trails-vite.json"), config.configPath);
  await this.setupTypes(root.join("config/application.ts").toString());
  await this.setupViteConfig(root.join("vite.config.ts").toString());
  let dir: string | undefined;
  for (const path of ["app/javascript", "app/packs"]) {
    if (await File.isExistAsync(root.join(path).toString())) {
      dir = path;
      break;
    }
  }
  if (dir) {
    await this.replaceFirstLine(
      config.configPath,
      "app/frontend",
      `    "sourceCodeDir": "${dir}",`,
    );
  }
  await this.setupContentSecurityPolicy(
    root.join("config/initializers/content-security-policy.ts"),
  );
  await this.appendUnlessPresent(root.join("Procfile.dev"), "web: bin/trails s", {
    pattern: "web:",
  });
}

/**
 * @internal
 * @missingRailsArgs inject_line_after — PERMANENT
 */
async function setupContentSecurityPolicy(this: InstallHost, cspFile: Pathname): Promise<void> {
  if (!(await File.isExistAsync(cspFile.toString()))) return;

  await this.injectLineAfter(
    cspFile,
    "scriptSrc",
    `// You may need to enable this in production as well depending on your setup.
//    ...(Trails.env.isTest() && { scriptSrc: ["'self'", "blob:"] }),
`,
  );
  await this.injectLineAfter(
    cspFile,
    "connectSrc",
    `// Allow @vite/client to hot reload changes in development
//    ...(Trails.env.isDevelopment() && { connectSrc: ["'self'", \`ws://\${ViteAssets.config().hostWithPort}\`] }),
`,
  );
  await this.injectLineAfter(
    cspFile,
    "scriptSrc",
    `// Allow @vite/client to hot reload javascript changes in development
//    ...(Trails.env.isDevelopment() && { scriptSrc: ["'self'", "'unsafe-eval'", \`http://\${ViteAssets.config().hostWithPort}\`] }),
`,
  );
  await this.injectLineAfter(
    cspFile,
    "styleSrc",
    `// Allow @vite/client to hot reload style changes in development
//    ...(Trails.env.isDevelopment() && { styleSrc: ["'self'", "'unsafe-inline'"] }),
`,
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function setupTypes(this: InstallHost, application: string): Promise<void> {
  if (!(await File.isExistAsync(application))) return;

  const source = await File.readAsync(application);
  if (source.includes(`"@blazetrails/vite-trails"`)) return;
  await File.writeAsync(application, `import type {} from "@blazetrails/vite-trails";\n${source}`);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function setupViteConfig(this: InstallHost, viteConfig: string): Promise<void> {
  const source = await File.readAsync(viteConfig);
  if (source.includes("vite-plugin-ruby")) return;

  const added = source.replace(
    /(\bplugins:\s*\[)(\s*)/,
    (_match, open: string, space: string) => `${open}${space}RubyPlugin(),${space || " "}`,
  );
  if (added === source) {
    this.say(`Add RubyPlugin() from "vite-plugin-ruby" to the plugins in ${viteConfig}`);
    return;
  }
  const at = Math.max(added.search(/^import /m), 0);
  await File.writeAsync(
    viteConfig,
    `${added.slice(0, at)}import RubyPlugin from "vite-plugin-ruby";\n${added.slice(at)}`,
  );
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
async function installJsPackages(this: InstallHost, deps: string): Promise<void> {
  const { dependencies, devDependencies } = JSON.parse(
    await (await this.root()).join("package.json").read(),
  );
  const declared = { ...dependencies, ...devDependencies };
  const missing = deps
    .split(" ")
    .filter((dep) => !Object.hasOwn(declared, dep.slice(0, dep.lastIndexOf("@"))));
  if (missing.length > 0) await rbCallSuper(this, installJsPackages, missing.join(" "));
}

/** @missingRailsArgs inject_line_before — PERMANENT */
async function installSampleFiles(this: InstallHost): Promise<void> {
  const config = this.config();
  if (
    !(await File.isExistAsync(config.resolvedEntrypointsDir().join("application.js").toString()))
  ) {
    await this.cp(
      Install.TRAILS_TEMPLATES.join("entrypoints/application.js"),
      config.resolvedEntrypointsDir().join("application.js"),
    );
  }

  const layoutFile = (await this.root()).join("app/views/layouts/application.html.tse");
  if (await File.isExistAsync(layoutFile.toString())) {
    await this.injectLineBefore(
      layoutFile,
      "</head>",
      `    <%= await viteClientTag() %>
    <%= await viteJavascriptTag("application") %>
    <!--
      If using a TypeScript entrypoint file:
        viteTypescriptTag("application")

      If using a .jsx or .tsx entrypoint, add the extension:
        viteJavascriptTag("application.jsx")

      Visit the guide for more information: https://vite-ruby.netlify.app/guide/rails
    -->
`,
    );
  }
}

const Install = defineModule(
  { TRAILS_TEMPLATES, setupAppFiles, installSampleFiles },
  {},
  { setupContentSecurityPolicy, setupTypes, setupViteConfig, installJsPackages },
);

export const CLI = { Build, Install };

prepend(ViteAssetsCLI.Build, CLI.Build);
prepend(ViteAssetsCLI.Dev, Dev);
prepend(ViteAssetsCLI.Install, CLI.Install);

ViteTrails.CLI = CLI;
