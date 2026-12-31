import "./constants.engine.generated.js";
import { Numeric } from "@blazetrails/activesupport/core-ext/numeric/bytes";
import {
  OrderedOptions,
  InheritableOptions,
  compactBlank,
  minutes,
  onLoad,
  runLoadHooks,
  squish,
  TopLevel,
  type Duration,
} from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { constDefined, include, prepend } from "@blazetrails/ruby-compat/include";
import { loadIseqEval, rbFRequire, resolveTsThenJs } from "@blazetrails/ruby-compat/load";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbObjSingletonClass } from "@blazetrails/ruby-compat/object";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbAutoloadLoad } from "@blazetrails/ruby-compat/variable";
import { Reflection, type Base } from "@blazetrails/activerecord";
import { setMultipleFileFieldIncludeHidden } from "@blazetrails/actionview/helpers/form-helper";
import type { TestCase } from "@blazetrails/activesupport/test-case";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/active-job";
import "@blazetrails/trailties/trailties/active-record";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import "./constants.generated.js";
import { ActiveStorage, Transformers } from "./active-storage.js";
import type { NullTransformer } from "./transformers/null-transformer.js";
import type { Vips as VipsTransformer } from "./transformers/vips.js";
import type { ImageMagick as ImageMagickTransformer } from "./transformers/image-magick.js";
import "./deprecator.js";
import { Model } from "./attached/model.js";
import { ActiveRecordExtensions, ReflectionExtension } from "./reflection.js";
import { PopplerPDFPreviewer } from "./previewer/poppler-pdf-previewer.js";
import { MuPDFPreviewer } from "./previewer/mupdf-previewer.js";
import { VideoPreviewer } from "./previewer/video-previewer.js";
import { ImageMagick } from "./analyzer/image-analyzer/image-magick.js";
import { Vips } from "./analyzer/image-analyzer/vips.js";
import { VideoAnalyzer } from "./analyzer/video-analyzer.js";
import { AudioAnalyzer } from "./analyzer/audio-analyzer.js";
import { Configurator } from "./service/configurator.js";
import { Registry } from "./service/registry.js";
import type { Blob } from "./app/models/active-storage/blob.js";

export interface ActiveStorageConfig extends OrderedOptions {
  logger?: (typeof ActiveStorage)["logger"];
  variantProcessor?: string | null;
  previewers?: (typeof ActiveStorage)["previewers"];
  analyzers?: (typeof ActiveStorage)["analyzers"];
  paths?: OrderedOptions;
  routesPrefix?: string;
  drawRoutes?: boolean;
  resolveModelToRoute?: string;
  supportedImageProcessingMethods?: string[];
  unsupportedImageProcessingArguments?: unknown;
  variableContentTypes?: string[];
  webImageContentTypes?: string[];
  contentTypesToServeAsBinary?: string[];
  touchAttachmentRecords?: boolean;
  serviceUrlsExpireIn?: Duration;
  urlsExpireIn?: Duration | null;
  contentTypesAllowedInline?: string[];
  binaryContentType?: string;
  videoPreviewArguments?: string;
  trackVariants?: boolean;
  ffmpegAllowedFormats?: string[] | string | null;
  streamingChunkMaxSize?: number;
  queues?: InheritableOptions;
  precompileAssets?: boolean;
  serviceConfigurations?: Record<string, Record<string, unknown> | null | undefined>;
  service?: string | null;
  multipleFileFieldIncludeHidden?: boolean | null;
}

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    activeStorage: ActiveStorageConfig;
  }
}

declare module "@blazetrails/ruby-compat/object" {
  interface TrailsConfiguration {
    activeStorage: ActiveStorageConfig;
  }
}

/**
 * @missingRailsCall parse — PERMANENT
 * @inventedArm import — PERMANENT
 * @inventedArm if — PERMANENT
 * @inventedArm loadPath — PERMANENT
 */
export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.url);

    this.isolateNamespace(ActiveStorage);

    this.config.paths().add("config/routes.ts", {
      with: File.join(import.meta.dirname, "config", `routes${File.extname(import.meta.filename)}`),
    });

    this.config.paths().add("db/migrate", { with: "lib/db/migrate" });
    this.config.paths().add("lib/tasks", {
      with: File.join(import.meta.dirname, "tasks"),
      glob: `*${File.extname(import.meta.filename)}`,
    });

    this.config.set("activeStorage", new OrderedOptions());
    this.config.activeStorage.previewers = [PopplerPDFPreviewer, MuPDFPreviewer, VideoPreviewer];
    this.config.activeStorage.analyzers = [Vips, ImageMagick, VideoAnalyzer, AudioAnalyzer];
    this.config.activeStorage.paths = new OrderedOptions();
    this.config.activeStorage.queues = new InheritableOptions();
    this.config.activeStorage.precompileAssets = true;
    this.config.activeStorage.ffmpegAllowedFormats = ActiveStorage.ffmpegAllowedFormats;

    this.config.activeStorage.variableContentTypes = [
      "image/png",
      "image/gif",
      "image/jpeg",
      "image/tiff",
      "image/bmp",
      "image/vnd.adobe.photoshop",
      "image/vnd.microsoft.icon",
      "image/webp",
      "image/avif",
      "image/heic",
      "image/heif",
    ];

    this.config.activeStorage.webImageContentTypes = ["image/png", "image/jpeg", "image/gif"];

    this.config.activeStorage.contentTypesToServeAsBinary = [
      "text/html",
      "image/svg+xml",
      "application/postscript",
      "application/x-shockwave-flash",
      "text/xml",
      "application/xml",
      "application/xhtml+xml",
      "application/mathml+xml",
      "text/cache-manifest",
    ];

    this.config.activeStorage.contentTypesAllowedInline = [
      "image/webp",
      "image/avif",
      "image/png",
      "image/gif",
      "image/jpeg",
      "image/tiff",
      "image/bmp",
      "image/vnd.adobe.photoshop",
      "image/vnd.microsoft.icon",
      "application/pdf",
    ];

    this.config.eagerLoadNamespaces.push(ActiveStorage);

    this.initializer("active_storage.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("activeStorage", ActiveStorage.deprecator());
    });

    this.initializer("active_storage.configs", async () => {
      await ActiveStorage.loadPath["active_storage/image_magick"]();
      await ActiveStorage.loadPath["active_storage/vips"]();

      this.config.beforeInitialize((app) => {
        ActiveStorage.touchAttachmentRecords =
          app.config.activeStorage.touchAttachmentRecords !== false;
      });

      this.config.afterInitialize(async (app) => {
        const activeStorage = app.config.activeStorage;
        ActiveStorage.logger = activeStorage.logger || TopLevel.Trails!.logger!;
        ActiveStorage.variantProcessor = activeStorage.variantProcessor || "mini_magick";
        ActiveStorage.previewers = activeStorage.previewers || [];
        ActiveStorage.analyzers = activeStorage.analyzers || [];

        if (ActiveStorage.MINIMAGICK_AVAILABLE && !ActiveStorage.MINIMAGICK_UNSECURABLE) {
          ActiveStorage.ImageMagick!.applyPolicy();
        }

        try {
          switch (ActiveStorage.variantProcessor) {
            case "disabled":
              await rbFRequire(
                Transformers.loadPath,
                "active_storage/transformers/null_transformer",
              );
              ActiveStorage.variantTransformer =
                Transformers.NullTransformer as typeof NullTransformer;
              break;
            case "vips":
              await rbFRequire(Transformers.loadPath, "active_storage/transformers/vips");
              ActiveStorage.variantTransformer = Transformers.Vips as typeof VipsTransformer;
              break;
            case "mini_magick":
              await rbFRequire(Transformers.loadPath, "active_storage/transformers/image_magick");
              ActiveStorage.variantTransformer =
                Transformers.ImageMagick as typeof ImageMagickTransformer;
              break;
            default:
              ActiveStorage.variantTransformer = null;
          }
        } catch (error) {
          if (!(error instanceof LoadError)) throw error;
          if (/libvips/.test(error.message)) {
            ActiveStorage.logger!.warn(
              squish(`
                Using vips to process variants requires the libvips library.
                Please install libvips using the instructions on the libvips website.
              `),
            );
          } else if (/image_processing/.test(error.message)) {
            ActiveStorage.logger!.warn(
              squish(`
                Generating image variants require the image_processing gem.
                Please add \`gem "image_processing", "~> 1.2"\` to your Gemfile
                or set \`config.active_storage.variant_processor = :disabled\`.
              `),
            );
          } else if (/'wasm-vips'/.test(error.message)) {
            ActiveStorage.logger!.warn(
              squish(`
                Generating image variants with libvips requires the ruby-vips gem.
                Please add \`gem "ruby-vips", "~> 2.3"\` to your Gemfile.
              `),
            );
          } else if (/'@blazetrails\/mini-magick'/.test(error.message)) {
            ActiveStorage.logger!.warn(
              squish(`
                Generating image variants with ImageMagick requires the mini_magick gem.
                Please add \`gem "mini_magick", "~> 5.1"\` to your Gemfile.
              `),
            );
          } else {
            throw error;
          }
        }

        ActiveStorage.paths = (activeStorage.paths || {}) as Record<string, unknown>;
        ActiveStorage.routesPrefix = activeStorage.routesPrefix || "/trails/active_storage";
        ActiveStorage.drawRoutes = activeStorage.drawRoutes !== false;
        ActiveStorage.resolveModelToRoute =
          activeStorage.resolveModelToRoute || "trails_storage_redirect";

        ActiveStorage.supportedImageProcessingMethods = [
          ...ActiveStorage.supportedImageProcessingMethods,
          ...(activeStorage.supportedImageProcessingMethods || []),
        ];
        ActiveStorage.unsupportedImageProcessingArguments =
          activeStorage.unsupportedImageProcessingArguments || [
            "-debug",
            "-display",
            "-distribute-cache",
            "-help",
            "-path",
            "-print",
            "-set",
            "-verbose",
            "-version",
            "-write",
            "-write-mask",
          ];

        ActiveStorage.variableContentTypes = activeStorage.variableContentTypes || [];
        ActiveStorage.webImageContentTypes = activeStorage.webImageContentTypes || [];
        ActiveStorage.contentTypesToServeAsBinary = activeStorage.contentTypesToServeAsBinary || [];
        ActiveStorage.serviceUrlsExpireIn = activeStorage.serviceUrlsExpireIn || minutes(5);
        ActiveStorage.urlsExpireIn = activeStorage.urlsExpireIn ?? null;
        ActiveStorage.contentTypesAllowedInline = activeStorage.contentTypesAllowedInline || [];
        ActiveStorage.binaryContentType =
          activeStorage.binaryContentType || "application/octet-stream";
        ActiveStorage.videoPreviewArguments =
          activeStorage.videoPreviewArguments || "-y -vframes 1 -f image2";
        ActiveStorage.ffmpegAllowedFormats = activeStorage.ffmpegAllowedFormats ?? null;
        ActiveStorage.trackVariants = activeStorage.trackVariants || false;
        ActiveStorage.streamingChunkMaxSize =
          activeStorage.streamingChunkMaxSize || Numeric.megabytes(100);
      });
    });

    this.initializer("active_storage.attached", () => {
      onLoad("active_record", function (this: typeof Base) {
        include(this, Model);
      });
    });

    this.initializer("active_storage.verifier", () => {
      this.config.afterInitialize((app) => {
        ActiveStorage.verifier = app.messageVerifier("ActiveStorage");
      });
    });

    this.initializer("active_storage.services", async (app) => {
      /** @inventedArm resolveTsThenJs — PERMANENT */
      let configFile = resolveTsThenJs(
        File.join(TopLevel.Trails!.root()!, `config/storage/${TopLevel.Trails!.env}.ts`),
      );
      if (!(await File.isExistAsync(configFile)))
        configFile = resolveTsThenJs(File.join(TopLevel.Trails!.root()!, "config/storage.ts"));
      const configFileExist = await File.isExistAsync(configFile);
      const mod: { default?: Record<string, Record<string, unknown> | null | undefined> } | null =
        configFileExist && app.config.activeStorage.serviceConfigurations == null
          ? await loadIseqEval(configFile)
          : null;
      const loadConfigurations = (): Promise<void> =>
        Configurator.load(app.config.activeStorage.serviceConfigurations ?? mod?.default ?? {});
      await loadConfigurations();
      onLoad("active_storage_blob", () => {
        const configs = (app.config.activeStorage.serviceConfigurations ||= (() => {
          if (!configFileExist)
            throw new RuntimeError(`Couldn't find Active Storage configuration in ${configFile}`);

          return mod!.default ?? {};
        })());

        const blob = ActiveStorage.Blob as typeof Blob;
        blob.services = new Registry(configs);

        const configChoice = app.config.activeStorage.service;
        if (configChoice != null) {
          blob.service = blob.services.fetch(configChoice);
        }
      });

      /**
       * @inventedArm onSetup — PERMANENT
       * @inventedArm load — PERMANENT
       */
      await app.autoloaders.main.onSetup(async () => {
        await loadConfigurations();
        await rbAutoloadLoad(ActiveStorage, "Blob");
      });
    });

    this.initializer("active_storage.queues", () => {
      this.config.afterInitialize((app) => {
        ActiveStorage.queues = (app.config.activeStorage.queues || {}) as Record<string, unknown>;
      });
    });

    this.initializer("active_storage.reflection", () => {
      onLoad("active_record", function (this: typeof Base) {
        include(this, ActiveRecordExtensions);
        prepend(rbObjSingletonClass(Reflection), ReflectionExtension);
        runLoadHooks("active_storage_reflection", Reflection);
      });
    });

    this.initializer("action_view.configuration", () => {
      this.config.afterInitialize((app) => {
        onLoad("action_view", () => {
          const multipleFileFieldIncludeHidden =
            app.config.activeStorage.multipleFileFieldIncludeHidden;

          if (multipleFileFieldIncludeHidden != null) {
            setMultipleFileFieldIncludeHidden(multipleFileFieldIncludeHidden);
          }
        });
      });
    });

    this.initializer("active_storage.asset", () => {
      this.config.afterInitialize((app) => {
        if (app.config.isRespondTo("assets") && app.config.activeStorage.precompileAssets) {
          const assets = app.config.get("assets") as { precompile: string[] };
          assets.precompile = [...assets.precompile, "activestorage", "activestorage.esm"];
        }
      });
    });

    this.initializer("active_storage.fixture_set", async () => {
      if (
        constDefined(TopLevel, "ActiveSupport::TestCase") ||
        constDefined(TopLevel, "ActiveRecord::FixtureSet")
      ) {
        await ActiveStorage.loadPath["active_storage/fixture_set"]();
      }

      onLoad("active_record_fixture_set", () => {
        ActiveStorage.FixtureSet!.fileFixturePath ||= File.join(
          TopLevel.Trails!.root()!,
          ...(compactBlank<string | undefined>([
            env.FIXTURES_PATH ?? File.join("test", "fixtures"),
            env.FIXTURES_DIR,
            "files",
          ]) as string[]),
        );
      });

      onLoad("active_support_test_case", function (this: typeof TestCase) {
        ActiveStorage.FixtureSet!.fileFixturePath = this.fileFixturePath;
      });
    });
  }
}

ActiveStorage.Engine = Engine;
