import "../../../constants.inertia-install-install-generator.generated.js";
import { include, moduleParentName, titleize, type Included } from "@blazetrails/activesupport";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { constDefined } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Pathname } from "@blazetrails/ruby-compat/pathname";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { chmod } from "@blazetrails/thor/actions/file-manipulation";
import { insertIntoFile } from "@blazetrails/thor/actions/inject-into-file";
import type { Shell } from "@blazetrails/thor/shell";
import { Base, Generators, type GeneratorOptions } from "@blazetrails/trailties/generators";
import { Helpers } from "./helpers.js";
import { JSPackageManager } from "./js-package-manager.js";

type FrameworkConfig = {
  get(key: "packages" | "packages_ts"): string[];
  get(key: "copy_files" | "copy_files_ts" | "copy_files_js"): Hash<string, string>;
  get(key: "inertia_package" | "vite_plugin_import" | "vite_plugin_call"): string;
};

interface InstallGeneratorOptions extends GeneratorOptions {
  framework?: string;
  inertiaVersion?: string;
  typescript?: boolean;
  packageManager?: string;
  interactive?: boolean;
  tailwind?: boolean;
  examplePage?: boolean;
  verbose?: boolean;
}

const FRAMEWORKS = YAML.loadFile(File.expandPath("./frameworks.yml", import.meta.dirname)) as Map<
  string,
  FrameworkConfig
>;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InstallGenerator extends Included<typeof Helpers> {}

/** @missingRailsCall yes? — PERMANENT */
export class InstallGenerator extends Base {
  static {
    Object.defineProperty(this, "name", { value: "Inertia::Generators::InstallGenerator" });
    include(this, Helpers);

    this.sourceRoot(File.expandPath("./templates", import.meta.dirname));

    this.classOption("framework", {
      type: "string",
      desc: "The framework you want to use with Inertia",
      enum: [...FRAMEWORKS.keys()],
      default: null,
    });

    this.classOption("inertiaVersion", {
      type: "string",
      default: "latest",
      desc: "The version of Inertia.js to install",
    });

    this.classOption("typescript", {
      type: "boolean",
      default: false,
      desc: "Whether to use TypeScript",
    });

    this.classOption("packageManager", {
      type: "string",
      default: null,
      enum: JSPackageManager.packageManagers(),
      desc: "The package manager you want to use to install Inertia's npm packages",
    });

    this.classOption("interactive", {
      type: "boolean",
      default: true,
      desc: "Whether to prompt for optional installations",
    });

    this.classOption("tailwind", {
      type: "boolean",
      default: false,
      desc: "Whether to install Tailwind CSS",
    });
    this.classOption("examplePage", {
      type: "boolean",
      default: true,
      desc: "Whether to add an example Inertia page",
    });

    this.classOption("verbose", {
      type: "boolean",
      default: false,
      desc: "Run the generator in verbose mode",
    });

    this.removeClassOption("skipNamespace", "skipCollisionCheck");

    this.methodAdded("install");
  }

  /** @noRailsEquivalent PERMANENT */
  declare options: InstallGeneratorOptions;
  /** @noRailsEquivalent PERMANENT */
  declare sayError: Shell["sayError"];
  /** @noRailsEquivalent PERMANENT */
  declare chmod: OmitThisParameter<typeof chmod>;
  /** @noRailsEquivalent PERMANENT */
  declare insertIntoFile: OmitThisParameter<typeof insertIntoFile>;
  /** @internal */
  private _applicationLayout?: Pathname;
  /** @internal */
  private _packageManager?: JSPackageManager;
  /** @internal */
  private _viteConfigPath?: string | null;
  /** @internal */
  private _installTailwind?: boolean;
  /** @internal */
  private _typescript?: boolean;
  /** @internal */
  private _framework?: string;

  /** @noRailsEquivalent PERMANENT */
  async template(source: string, ...args: unknown[]): Promise<string> {
    return Generators.addGeneratedFile((await super.template(source, ...args)) as string);
  }

  async install(): Promise<void> {
    this.say("Installing Inertia's Trails adapter");

    if (!(await this.isRubyViteInstalled())) this.installVite();

    Generators.addGeneratedFile(this.viteConfigPath()!);

    if (await this.isTypescript()) await this.installTypescript();

    if (await this.isInstallTailwind()) await this.installTailwind();

    await this.installInertia();

    if (this.options.examplePage) await this.installExamplePage();

    this.say("Copying bin/dev");
    await this.copyFile("dev", "bin/dev");
    await this.chmod("bin/dev", 0o755, { verbose: this.isVerbose() });

    this.say("Inertia's Trails adapter successfully installed", ":green");
  }

  /**
   * @internal
   * @missingRailsCall to_json — PERMANENT
   * @missingRailsArgs insert_into_file — PERMANENT
   * @missingRailsArgs say_error — PERMANENT
   */
  private async installInertia(): Promise<void> {
    const framework = await this.framework();
    this.say("Adding Inertia's Trails adapter initializer");
    await this.template(
      "initializer.ts",
      this.filePath(`config/initializers/inertia-rails${this.ext()}`),
    );

    this.say("Installing Inertia npm packages");
    await this.addDependencies(
      await this.inertiaPackage(),
      ...FRAMEWORKS.get(framework)!.get("packages"),
    );

    const viteConfigPath = this.viteConfigPath()!;
    if (!File.read(viteConfigPath).includes("@inertiajs/vite")) {
      this.say("Adding Inertia Vite plugin");
      await this.gsubFile(viteConfigPath, /(plugins: \[.*?)(\n\s*\])/s, "\\1\n    inertia(),\\2");
      await this.prependFile(viteConfigPath, "import inertia from '@inertiajs/vite'\n");
    }

    if (!File.read(viteConfigPath).includes(FRAMEWORKS.get(framework)!.get("vite_plugin_import"))) {
      this.say(`Adding Vite plugin for ${framework}`);
      await this.gsubFile(
        viteConfigPath,
        /(plugins: \[.*?)(\n\s*\])/s,
        `\\1\n    ${FRAMEWORKS.get(framework)!.get("vite_plugin_call")},\\2`,
      );
      await this.prependFile(
        viteConfigPath,
        `${FRAMEWORKS.get(framework)!.get("vite_plugin_import")}\n`,
      );
    }

    const inertiaEntrypoint = await this.inertiaEntrypoint();
    this.say(`Copying ${inertiaEntrypoint} entrypoint`);
    const entrypointPath = this.jsFilePath(`entrypoints/${inertiaEntrypoint}`);
    await this.copyFile(`${framework}/${inertiaEntrypoint}`, entrypointPath);
    Generators.addGeneratedFile(entrypointPath);
    if (!(await this.isSvelte())) {
      await this.insertIntoFile(
        entrypointPath,
        `\n  title: (title) => title || ${JSON.stringify(this.appTitle())},\n`,
        { after: "serverHead: true,\n" },
      );
    }

    if (await this.isSvelte()) {
      this.say("Copying svelte.config.js");
      await this.copyFile("svelte/svelte.config.js", this.filePath("svelte.config.js"));
      Generators.addGeneratedFile(this.filePath("svelte.config.js"));
    }

    this.say("Copying InertiaController");
    await this.template(
      "inertia-controller.ts",
      this.filePath(`app/controllers/inertia-controller${this.ext()}`),
    );
    if (constDefined(TopLevel, "ActionCable")) await this.installChannels();

    if (await this.applicationLayout().isExist()) {
      this.say(`Adding ${inertiaEntrypoint} script tag to the application layout`);
      const headers = `    <%= await ${await this.viteTag()} %>
    <%= inertiaSsrHead() %>
`;
      await this.insertIntoFile(this.applicationLayout().toString(), headers, {
        after: "<%= await viteClientTag() %>\n",
      });

      if (
        (await this.isReact()) &&
        !(await this.applicationLayout().read()).includes("viteReactRefreshTag")
      ) {
        this.say("Adding Vite React Refresh tag to the application layout");
        await this.insertIntoFile(
          this.applicationLayout().toString(),
          "<%= await viteReactRefreshTag() %>\n    ",
          { before: "<%= await viteClientTag() %>" },
        );
      }

      this.say(
        "Replacing the <title> tag with the inertia_meta_tags helper in the application layout",
      );
      await this.gsubFile(
        this.applicationLayout().toString(),
        /^(\s*)<title>.*<\/title>\s*\n/m,
        `\\1${this.inertiaMetaTagsLine()}\n`,
      );
    } else {
      this.sayError(
        "Could not find the application layout file. Please add the following tags manually:",
        ":red",
      );
      this.sayError("-  <title>...</title>");
      this.sayError(`+  ${this.inertiaMetaTagsLine()}`);
      this.sayError("+  <%= inertiaSsrHead() %>");
      if (await this.isReact()) this.sayError("+  <%= await viteReactRefreshTag() %>");
      this.sayError(`+  <%= await ${await this.viteTag()} %>`);
    }
  }

  /** @internal */
  private async installChannels(): Promise<void> {
    const baseChannel = `app/channels/application-cable/channel${this.ext()}`;
    if (!(await this.isFile(baseChannel)))
      await this.copyFile("application-cable/channel.ts", this.filePath(baseChannel));
    await this.template(
      "inertia-channel.ts",
      this.filePath(`app/channels/inertia-channel${this.ext()}`),
    );
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  private async installTypescript(): Promise<void> {
    const framework = await this.framework();
    this.say("Adding TypeScript support");

    await this.addDependencies(
      `@inertiajs/core@${this.options.inertiaVersion}`,
      ...(await this.undeclaredTypescript(FRAMEWORKS.get(framework)!.get("packages_ts"))),
      { dev: true },
    );

    this.say("Copying tsconfig and types");

    const tsconfigFiles = ["tsconfig.json", "tsconfig.node.json"];
    if (!(await this.isSvelte())) tsconfigFiles.push("tsconfig.app.json");

    let tsconfig = "tsconfig.json";
    if (await this.isFile("tsconfig.json")) {
      await this.excludePagesFromServer();
      tsconfigFiles.shift();
      tsconfig = "tsconfig.app.json";
      if (await this.isSvelte())
        await this.template(`${framework}/tsconfig.json`, this.filePath(tsconfig));
    }

    for (const file of tsconfigFiles) {
      await this.template(`${framework}/${file}`, this.filePath(file));
    }

    const typesFiles = ["types/vite-env.d.ts", "types/globals.d.ts", "types/index.ts"];
    for (const file of typesFiles) {
      await this.template(
        `${framework}/${file}`,
        this.filePath(`${this.jsDestinationPath()}/${file}`),
      );
    }

    this.say("Adding TypeScript check scripts to package.json");
    const [isSvelte, isReact, isVue] = [
      await this.isSvelte(),
      await this.isReact(),
      await this.isVue(),
    ];
    await this.updatePackageJson((packageJson) => {
      packageJson.scripts ??= {};
      if (isSvelte) {
        packageJson.scripts.check = `svelte-check --tsconfig ./${tsconfig} && tsc -p tsconfig.node.json`;
      } else if (isReact) {
        packageJson.scripts.check = "tsc -p tsconfig.app.json && tsc -p tsconfig.node.json";
      } else if (isVue) {
        packageJson.scripts.check = "vue-tsc -p tsconfig.app.json && tsc -p tsconfig.node.json";
      }
    });
  }

  /** @noRailsEquivalent PERMANENT */
  async undeclaredTypescript(packages: string[]): Promise<string[]> {
    const { dependencies, devDependencies } = JSON.parse(
      File.read(this.filePath("package.json")),
    ) as { dependencies?: object; devDependencies?: object };
    if (!Object.hasOwn({ ...dependencies, ...devDependencies }, "typescript")) return packages;
    return packages.filter((name) => !/^typescript(@|$)/.test(name));
  }

  /** @noRailsEquivalent PERMANENT */
  async excludePagesFromServer(): Promise<void> {
    const eslintConfig = this.filePath("eslint.config.mjs");
    const ignores = `    ignores: ["${this.jsDestinationPath()}/**"],\n`;
    if (File.isExist(eslintConfig) && !(await File.readAsync(eslintConfig)).includes(ignores)) {
      await this.insertIntoFile(eslintConfig, ignores, {
        after: /^ {4}files: \["\*\*\/\*\.ts"\],\n/m,
      });
    }
    const path = this.filePath("tsconfig.json");
    const source = await File.readAsync(path);
    if (source.includes(`"${this.jsDestinationPath()}"`)) return;
    if (/^\s*"exclude":/m.test(source)) {
      this.sayStatus(
        `Couldn't exclude \`${this.jsDestinationPath()}\` from tsconfig.json, add it manually`,
        ":red",
      );
      return;
    }
    await this.insertIntoFile(path, `\n  "exclude": ["${this.jsDestinationPath()}"],`, {
      after: /^\{/,
    });
  }

  /**
   * @internal
   * @missingRailsArgs route — PERMANENT
   */
  private async installExamplePage(): Promise<void> {
    const framework = await this.framework();
    this.say("Copying example Inertia controller");
    await this.template(
      "controller.ts",
      this.filePath(`app/controllers/inertia-example-controller${this.ext()}`),
    );

    this.say("Adding a route for the example Inertia controller");
    await this.route('this.get("inertia-example", { to: "inertia_example#index" });');
    if (!/^\s*this\.root\(/m.test(File.read(this.filePath("config/routes.ts"))))
      await this.route('this.root("inertia_example#index");');

    this.say("Copying page assets");
    const copyFiles = FRAMEWORKS.get(framework)!
      .get("copy_files")
      .merge(
        FRAMEWORKS.get(framework)!.get(`copy_files_${(await this.isTypescript()) ? "ts" : "js"}`),
      );
    for (const [source, destination] of copyFiles) {
      await this.template(
        `${framework}/${source}`,
        this.filePath(format(destination, { ":js_destination_path": this.jsDestinationPath() })),
      );
    }
  }

  /**
   * @internal
   * @missingRailsArgs insert_into_file — PERMANENT
   * @missingRailsArgs say_error — PERMANENT
   */
  private async installTailwind(): Promise<void> {
    this.say("Installing Tailwind CSS");
    await this.addDependencies(
      "tailwindcss",
      "@tailwindcss/vite",
      "@tailwindcss/forms",
      "@tailwindcss/typography",
    );
    await this.prependFile(this.viteConfigPath()!, "import tailwindcss from '@tailwindcss/vite'\n");
    await this.insertIntoFile(this.viteConfigPath()!, "\n    tailwindcss(),", {
      after: "plugins: [",
    });
    await this.copyFile("tailwind/application.css", this.jsFilePath("entrypoints/application.css"));
    Generators.addGeneratedFile(this.jsFilePath("entrypoints/application.css"));

    if (await this.applicationLayout().isExist()) {
      this.say("Adding Tailwind CSS to the application layout");
      await this.insertIntoFile(
        this.applicationLayout().toString(),
        '<%= await viteStylesheetTag("application") %>\n    ',
        { before: "<%= await viteClientTag() %>" },
      );
    } else {
      this.sayError(
        "Could not find the application layout file. Please add the following tags manually:",
        ":red",
      );
      if (await this.isInstallTailwind())
        this.sayError('+  <%= await viteStylesheetTag("application") %>');
    }
  }

  /**
   * @internal
   * @missingRailsCall install_vite? — PERMANENT
   * @missingRailsCall file_path — PERMANENT
   * @missingRailsCall typescript? — PERMANENT
   * @missingRailsCall verbose? — PERMANENT
   */
  private installVite(): never {
    this.sayError("This generator only supports Trails with Vite.", ":red");
    return exit(false);
  }

  /** @internal */
  private async isRubyViteInstalled(): Promise<boolean> {
    if ((await this.packageManager().isPresent()) && (await this.isRubyVite())) return true;

    if (!(await this.packageManager().isPresent())) {
      this.sayStatus("Could not find a package.json file to install Inertia to.", null);
    } else if (
      (await this.isGemInstalled("webpacker")) ||
      (await this.isGemInstalled("shakapacker"))
    ) {
      this.say("Webpacker or Shakapacker is installed.", ":yellow");
      this.say(
        "Vite Ruby can work alongside Webpacker or Shakapacker, but it might cause issues.",
        ":yellow",
      );
      this.say("Please see the Vite Ruby documentation for the migration guide:", ":yellow");
      this.say(
        "https://vite-ruby.netlify.app/guide/migration.html#webpacker-%F0%9F%93%A6",
        ":yellow",
      );
    } else {
      this.sayStatus(
        "Could not find a Vite configuration files " +
          "(`config/vite.json` & `vite.config.{ts,js,mjs,cjs,mts,cts}`).",
        null,
      );
    }
    return false;
  }

  /** @internal */
  private async isGemInstalled(name: string): Promise<boolean> {
    const regex = new RegExp(`"(?:@rails/)?${name}"\\s*:`);
    return (
      (await this.isFile("package.json")) && regex.test(File.read(this.filePath("package.json")))
    );
  }

  /** @internal */
  private applicationLayout(): Pathname {
    return (this._applicationLayout ??= new Pathname(
      this.filePath("app/views/layouts/application.html.tse"),
    ));
  }

  /** @internal */
  private async isRubyVite(): Promise<string | null | false> {
    return (await this.isFile("config/vite.json")) && this.viteConfigPath();
  }

  /** @internal */
  private packageManager(): JSPackageManager {
    return (this._packageManager ??= new JSPackageManager(this));
  }

  /** @internal */
  private async addDependencies(
    ...args: string[] | [...packages: string[], options: { dev?: boolean }]
  ): Promise<void> {
    const { dev = false } = (typeof args.at(-1) === "object" ? args.pop() : {}) as {
      dev?: boolean;
    };
    await this.packageManager().addDependencies(...(args as string[]), { dev });
  }

  /** @internal */
  private viteConfigPath(): string | null {
    return (this._viteConfigPath ??=
      Dir.glob(this.filePath("vite.config.{ts,js,mjs,cjs,mts,cts}"))[0] ?? null);
  }

  /** @internal */
  private async isInstallTailwind(): Promise<boolean> {
    if (this._installTailwind !== undefined) return this._installTailwind;

    return (this._installTailwind =
      this.options.tailwind ||
      ((await this.isYes("Would you like to install Tailwind CSS? (y/n)", ":green")) as boolean));
  }

  /** @internal */
  private async isTypescript(): Promise<boolean> {
    if (this._typescript !== undefined) return this._typescript;

    return (this._typescript =
      this.options.typescript ||
      ((await this.isYes("Would you like to use TypeScript? (y/n)", ":green")) as boolean));
  }

  /** @internal */
  private async inertiaEntrypoint(): Promise<string> {
    return `inertia.${(await this.isTypescript()) ? "ts" : "js"}${(await this.isReact()) ? "x" : ""}`;
  }

  /** @internal */
  private async viteTag(): Promise<string> {
    const tag = (await this.isTypescript()) ? "viteTypescriptTag" : "viteJavascriptTag";
    const filename = `"${(await this.isReact()) ? await this.inertiaEntrypoint() : "inertia"}"`;
    return `${tag}(${filename})`;
  }

  /** @internal */
  private isVerbose(): boolean | undefined {
    return this.options.verbose;
  }

  /** @internal */
  private inertiaMetaTagsLine(): string {
    return `<%= inertiaMetaTags({ defaultTitle: contentFor("title") ?? ${JSON.stringify(this.appTitle())} }) %>`;
  }

  /**
   * @internal
   * @missingRailsArgs module_parent_name — PERMANENT
   */
  private appTitle(): string {
    return titleize(moduleParentName(TopLevel.Trails!.application!.constructor)!);
  }

  /** @internal */
  private async isSvelte(): Promise<boolean> {
    return (await this.framework()).startsWith("svelte");
  }

  /** @internal */
  private async isReact(): Promise<boolean> {
    return (await this.framework()).startsWith("react");
  }

  /** @internal */
  private async isVue(): Promise<boolean> {
    return (await this.framework()).startsWith("vue");
  }

  /** @internal */
  private async inertiaPackage(): Promise<string> {
    return `${FRAMEWORKS.get(await this.framework())!.get("inertia_package")}@${this.options.inertiaVersion}`;
  }

  /** @internal */
  private async framework(): Promise<string> {
    return (this._framework ??=
      this.options.framework ??
      ((await this.ask("What framework do you want to use with Inertia?", ":green", {
        limitedTo: [...FRAMEWORKS.keys()],
        default: "react",
      })) as string));
  }
}
