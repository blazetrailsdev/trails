import { Pathname } from "@blazetrails/ruby-compat";
import { describe, expect, it, vi } from "vitest";
import { onLoad, runLoadHooks } from "@blazetrails/activesupport";
import { Base } from "@blazetrails/activerecord";
import { Identification } from "@blazetrails/globalid";
import {
  Dir,
  File,
  FileUtils,
  LoadError,
  RuntimeError,
  isModuleIncluded,
  registerCompiledFiles,
} from "@blazetrails/ruby-compat";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { Engine } from "../lib/engine.js";
import { Model } from "../lib/attached/model.js";
import { app } from "./support/database/setup.js";
import { Blob } from "../lib/app/models/active-storage/blob.js";
import { VariantRecord } from "../lib/app/models/active-storage/variant-record.js";
import { ActiveRecordExtensions } from "../lib/reflection.js";
import { ActiveStorage, Transformers } from "../lib/active-storage.js";
import { TopLevel, constantize } from "@blazetrails/activesupport";
import type { RouteSet } from "@blazetrails/actionpack";

describe("ActiveStorage::Engine", () => {
  it("includes the attachment modules and GlobalID::Identification into Base", () => {
    for (const mod of [Model, ActiveRecordExtensions, Identification]) {
      expect(isModuleIncluded(Base, mod)).toBe(true);
    }
  });

  it("finds its routes file through the config/routes.ts path", async () => {
    const routes = Engine.config.paths().get("config/routes.ts")!.existent();
    expect(routes).toEqual([File.expandPath("../lib/config/routes.ts", import.meta.dirname)]);
  });

  it("hands its routes file to the application's routes reloader", async () => {
    const initializer = TrailsEngine.initializers.find((i) => i.name === "add_routing_paths")!;
    await initializer.bind(Engine.instance()).run(app);
    expect(
      (app as unknown as { routesReloader(): { paths: string[] } }).routesReloader().paths,
    ).toContain(File.expandPath("../lib/config/routes.ts", import.meta.dirname));
  });

  it("draws nothing when draw_routes is false", async () => {
    const routes = TopLevel.Trails!.application!.routes() as unknown as RouteSet;
    const before = routes.routes().length;
    ActiveStorage.drawRoutes = false;
    try {
      // @ts-expect-error a query string forces a fresh evaluation
      await import("../lib/config/routes.js?draw_routes=false");
    } finally {
      ActiveStorage.drawRoutes = true;
    }
    expect(routes.routes().length).toBe(before);
  });

  it("replays active_storage_reflection for a class loaded after the hook fired", () => {
    const late = vi.fn();
    onLoad("active_storage_reflection", late);
    expect(late).toHaveBeenCalledOnce();
  });

  it("attaches previewImage and image to a Blob and VariantRecord evaluated after the hook fired", async () => {
    const saved = ActiveStorage.VariantRecord;
    const savedBlob = ActiveStorage.Blob;
    try {
      const late: typeof import("../lib/app/models/active-storage/variant-record.js") =
        // @ts-expect-error a query string forces a fresh evaluation
        await import("../lib/app/models/active-storage/variant-record.js?late");
      expect(late.VariantRecord).not.toBe(VariantRecord);
      expect(late.VariantRecord.reflectOnAssociation("imageAttachment")).not.toBeNull();
      const lateBlob: typeof import("../lib/app/models/active-storage/blob.js") =
        // @ts-expect-error a query string forces a fresh evaluation
        await import("../lib/app/models/active-storage/blob.js?late");
      expect(lateBlob.Blob).not.toBe(Blob);
      expect(lateBlob.Blob.reflectOnAssociation("previewImageAttachment")).not.toBeNull();
    } finally {
      ActiveStorage.VariantRecord = saved;
      ActiveStorage.Blob = savedBlob;
    }
  });

  it("attaches previewImage and image with no service argument", () => {
    expect(Blob.reflectOnAssociation("previewImageAttachment")).not.toBeNull();
    expect(VariantRecord.reflectOnAssociation("imageAttachment")).not.toBeNull();
  });

  it("an app that never sets ffmpeg_allowed_formats keeps the default whitelist after boot", () => {
    expect(ActiveStorage.ffmpegFormatWhitelistArguments()).toEqual([
      "-format_whitelist",
      "mov,matroska,avi,mpeg,mpegts,flv,asf,ogg,mp3,wav,flac,aac,aiff,caf",
    ]);
  });

  it("raises when Blob loads with no storage configuration", async () => {
    const trails = TopLevel.Trails!;
    const activeStorage = (
      trails.configuration as unknown as { activeStorage: { serviceConfigurations?: unknown } }
    ).activeStorage;
    const configs = activeStorage.serviceConfigurations;
    const root = vi.spyOn(trails, "root").mockReturnValue(new Pathname("/nonexistent-trails-root"));
    activeStorage.serviceConfigurations = undefined;
    try {
      const initializer = Engine.initializers.find((i) => i.name === "active_storage.services")!;
      const error = await Promise.resolve()
        .then(() => initializer.bind(Engine.instance()).run(app))
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RuntimeError);
      expect((error as Error).message).toBe(
        "Couldn't find Active Storage configuration in /nonexistent-trails-root/config/storage.ts",
      );
      expect(() => runLoadHooks("active_storage_blob", Blob)).toThrow(RuntimeError);
    } finally {
      root.mockRestore();
      activeStorage.serviceConfigurations = configs;
    }
  });

  it("active_storage.services fails at boot for a service adapter that will not load", async () => {
    const activeStorage = (
      TopLevel.Trails!.configuration as unknown as {
        activeStorage: { serviceConfigurations?: unknown; service?: unknown };
      }
    ).activeStorage;
    const { serviceConfigurations: configs, service } = activeStorage;
    const services = Blob.services;
    activeStorage.serviceConfigurations = { bigfoot: { service: "Bigfoot" } };
    activeStorage.service = "bigfoot";
    try {
      const initializer = Engine.initializers.find((i) => i.name === "active_storage.services")!;
      await expect(
        Promise.resolve().then(() => initializer.bind(Engine.instance()).run(app)),
      ).rejects.toThrow(new RuntimeError('Missing service adapter for "Bigfoot"'));
    } finally {
      activeStorage.serviceConfigurations = configs;
      activeStorage.service = service;
      Blob.services = services;
    }
  });

  it("active_storage.services resolves configurations assigned after the initializer", async () => {
    const activeStorage = (
      TopLevel.Trails!.configuration as unknown as {
        activeStorage: { serviceConfigurations?: unknown; service?: unknown };
      }
    ).activeStorage;
    const { serviceConfigurations: configs, service } = activeStorage;
    const { services, service: blobService } = Blob;
    activeStorage.serviceConfigurations = { local: { service: "Disk", root: "tmp/storage" } };
    activeStorage.service = "local";
    try {
      const initializer = Engine.initializers.find((i) => i.name === "active_storage.services")!;
      let setup!: () => Promise<unknown>;
      const booting = Object.create(app, {
        autoloaders: {
          value: { main: { onSetup: (block: typeof setup) => void (setup = block) } },
        },
      });
      await initializer.bind(Engine.instance()).run(booting);
      activeStorage.serviceConfigurations = {
        s3: { service: "S3", bucket: "bucket", region: "us-east-1" },
        gcs: { service: "GCS", bucket: "bucket", project: "project" },
      };
      activeStorage.service = "s3";
      await setup();
      runLoadHooks("active_storage_blob", Blob);
      expect(Blob.service!.constructor).toBe(constantize("ActiveStorage::Service::S3Service"));
      expect(Blob.services.fetch("gcs").constructor).toBe(
        constantize("ActiveStorage::Service::GCSService"),
      );
    } finally {
      activeStorage.serviceConfigurations = configs;
      activeStorage.service = service;
      Blob.services = services;
      Blob.service = blobService;
    }
  });

  it("active_storage.services reads config/storage.ts through the compiled-file map", async () => {
    const trails = TopLevel.Trails!;
    const activeStorage = (
      trails.configuration as unknown as { activeStorage: { serviceConfigurations?: unknown } }
    ).activeStorage;
    const configs = activeStorage.serviceConfigurations;
    const services = Blob.services;
    const tmp = Dir.mktmpdir("compiled_storage");
    FileUtils.mkdirP(`${tmp}/config`);
    File.write(`${tmp}/config/storage.ts`, 'throw new Error("read from disk");\n');
    const loads: string[] = [];
    const compiled = { local: { service: "Disk", root: `${tmp}/storage` } };
    registerCompiledFiles(tmp, {
      "config/storage.ts": async () => (loads.push("config/storage.ts"), { default: compiled }),
    });
    const root = vi.spyOn(trails, "root").mockReturnValue(new Pathname(tmp));
    activeStorage.serviceConfigurations = undefined;
    try {
      const initializer = Engine.initializers.find((i) => i.name === "active_storage.services")!;
      await initializer.bind(Engine.instance()).run(app);
      runLoadHooks("active_storage_blob", Blob);

      expect(loads).toEqual(["config/storage.ts"]);
      expect(activeStorage.serviceConfigurations).toBe(compiled);
    } finally {
      root.mockRestore();
      activeStorage.serviceConfigurations = configs;
      Blob.services = services;
      FileUtils.rmRf(tmp);
    }
  });

  it("active_storage.services reads config/storage.js in a compiled root", async () => {
    const trails = TopLevel.Trails!;
    const activeStorage = (
      trails.configuration as unknown as { activeStorage: { serviceConfigurations?: unknown } }
    ).activeStorage;
    const configs = activeStorage.serviceConfigurations;
    const services = Blob.services;
    const tmp = Dir.mktmpdir("compiled_storage_js");
    FileUtils.mkdirP(`${tmp}/config`);
    File.write(
      `${tmp}/config/storage.js`,
      `export default { local: { service: "Disk", root: ${JSON.stringify(`${tmp}/storage`)} } };\n`,
    );
    const root = vi.spyOn(trails, "root").mockReturnValue(new Pathname(tmp));
    activeStorage.serviceConfigurations = undefined;
    try {
      const initializer = Engine.initializers.find((i) => i.name === "active_storage.services")!;
      await initializer.bind(Engine.instance()).run(app);
      runLoadHooks("active_storage_blob", Blob);

      expect(activeStorage.serviceConfigurations).toEqual({
        local: { service: "Disk", root: `${tmp}/storage` },
      });
    } finally {
      root.mockRestore();
      activeStorage.serviceConfigurations = configs;
      Blob.services = services;
      FileUtils.rmRf(tmp);
    }
  });

  it("does not load Blob when the engine loads", async () => {
    vi.resetModules();
    const { ActiveStorage: fresh } = await import("../lib/active-storage.js");
    await import("../lib/engine.js");
    expect(fresh.Blob).toBeUndefined();
  });
});

async function warningFor(error: Error): Promise<unknown[][]> {
  const callbacks: ((app: unknown) => unknown)[] = [];
  const config = Engine.instance().config;
  const afterInitialize = vi.spyOn(config, "afterInitialize").mockImplementation((block) => {
    callbacks.push(block as (app: unknown) => unknown);
    return [];
  });
  const beforeInitialize = vi.spyOn(config, "beforeInitialize").mockImplementation(() => []);
  const feature = "active_storage/transformers/image_magick";
  const load = Transformers.loadPath[feature];
  Transformers.loadPath[feature] = async () => {
    throw error;
  };
  const saved = {
    logger: ActiveStorage.logger,
    variantProcessor: ActiveStorage.variantProcessor,
    previewers: ActiveStorage.previewers,
    analyzers: ActiveStorage.analyzers,
    variantTransformer: ActiveStorage.variantTransformer,
  };
  const warn = vi.fn();
  try {
    const initializer = Engine.initializers.find((i) => i.name === "active_storage.configs")!;
    await initializer.bind(Engine.instance()).run(app);
    await callbacks[0]({
      config: { activeStorage: { variantProcessor: "mini_magick", logger: { warn } } },
    });
    return warn.mock.calls;
  } finally {
    afterInitialize.mockRestore();
    beforeInitialize.mockRestore();
    Transformers.loadPath[feature] = load;
    Object.assign(ActiveStorage, saved);
  }
}

const moduleNotFound = (message: string) =>
  Object.assign(new Error(message), { code: "ERR_MODULE_NOT_FOUND" });

describe("ActiveStorage::Engine active_storage.configs", () => {
  it("warns instead of raising when the mini_magick package is missing", async () => {
    expect(
      await warningFor(
        moduleNotFound(
          "Cannot find package '@blazetrails/mini-magick' imported from /app/node_modules/@blazetrails/image-processing/dist/mini-magick.js",
        ),
      ),
    ).toEqual([
      [
        'Generating image variants with ImageMagick requires the mini_magick gem. Please add `gem "mini_magick", "~> 5.1"` to your Gemfile.',
      ],
    ]);
  });

  it("warns instead of raising when the wasm-vips package is missing", async () => {
    expect(
      await warningFor(
        moduleNotFound(
          "Cannot find package 'wasm-vips' imported from /app/node_modules/@blazetrails/image-processing/dist/vips.js",
        ),
      ),
    ).toEqual([
      [
        'Generating image variants with libvips requires the ruby-vips gem. Please add `gem "ruby-vips", "~> 2.3"` to your Gemfile.',
      ],
    ]);
  });

  it("warns instead of raising when the image_processing package is missing", async () => {
    expect(
      await warningFor(
        new LoadError(
          'Generating image variants require the image_processing gem. Please add `gem "image_processing", "~> 1.2"` to your Gemfile.',
        ),
      ),
    ).toEqual([
      [
        'Generating image variants require the image_processing gem. Please add `gem "image_processing", "~> 1.2"` to your Gemfile or set `config.active_storage.variant_processor = :disabled`.',
      ],
    ]);
  });
});
