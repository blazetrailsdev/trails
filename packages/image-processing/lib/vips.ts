import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { getChildProcess } from "@blazetrails/ruby-compat/child-process-adapter";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Tempfile } from "@blazetrails/ruby-compat/tempfile";
import WasmVips from "wasm-vips";
import { Error } from "./image-processing.js";
import { Chainable, chainableProxy, type ChainableHost } from "./chainable.js";
import { ImageProcessing } from "./namespaces.js";
import { Processor as BaseProcessor } from "./processor.js";

type Options = Record<string, unknown>;
type Image = InstanceType<Awaited<ReturnType<typeof WasmVips>>["Image"]>;

/** @noRailsEquivalent PERMANENT */
export const vips = await WasmVips({ dynamicLibraries: ["vips-resvg.wasm", "vips-heif.wasm"] });

const MAGICKLOAD_CLASS_HIERARCHY = new Set([
  "VipsOperation",
  "VipsForeign",
  "VipsForeignLoad",
  "VipsForeignLoadMagick",
  "VipsForeignLoadMagick7",
]);
let magickloadBlocked = false;

const blockUntrusted = vips.blockUntrusted.bind(vips);
const operationBlock = vips.operationBlock.bind(vips);
/**
 * @noRailsEquivalent PERMANENT
 * @inventedArm magickloadBlocked — PERMANENT
 */
vips.blockUntrusted = (state: boolean) => {
  blockUntrusted(state);
  magickloadBlocked = state;
};
/**
 * @noRailsEquivalent PERMANENT
 * @inventedArm magickloadBlocked — PERMANENT
 */
vips.operationBlock = (name: string, state: boolean) => {
  operationBlock(name, state);
  if (MAGICKLOAD_CLASS_HIERARCHY.has(name)) magickloadBlocked = state;
};

/** @noRailsEquivalent PERMANENT */
export function foreignFindLoad(filename: string): string | null {
  try {
    const options: Record<string, unknown> = { foreignFindLoad: true };
    vips.Image.newFromFile(filename, options).delete();
  } catch (error) {
    return (
      /unable to call (VipsForeignLoad\w+)/.exec(String((error as Error).message))?.[1] ?? null
    );
  }
  return null;
}

function atLeastLibvips(x: number, y: number): boolean {
  const major = Number(vips.version(0));
  const minor = Number(vips.version(1));
  return major > x || (major === x && minor >= y);
}

if (!atLeastLibvips(8, 6)) {
  throw new RuntimeError("image_processing/vips requires libvips 8.6+");
}

const MAX_COORD = 10_000_000;

function addAlpha(image: Image): Image {
  const maxAlpha =
    image.interpretation === "grey16" || image.interpretation === "rgb16" ? 65535 : 255;
  return image.bandjoin(maxAlpha);
}

const LOAD_OPTIONS = "memory access fail_on revalidate flags fail sequential disc";
const SAVE_OPTIONS = "keep background page_height profile strip";

/** @noRailsEquivalent PERMANENT */
const INTROSPECT_OPTIONAL_INPUT: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    analyzeload: LOAD_OPTIONS,
    csvload: `skip lines whitespace separator ${LOAD_OPTIONS}`,
    gifload: `n page ${LOAD_OPTIONS}`,
    heifload: `page n thumbnail unlimited ${LOAD_OPTIONS}`,
    jpegload: `shrink autorotate unlimited ${LOAD_OPTIONS}`,
    jxlload: `page n ${LOAD_OPTIONS}`,
    magickload: `density page n ${LOAD_OPTIONS}`,
    matrixload: LOAD_OPTIONS,
    pngload: `page n unlimited ${LOAD_OPTIONS}`,
    ppmload: LOAD_OPTIONS,
    qoiload: LOAD_OPTIONS,
    radload: LOAD_OPTIONS,
    svgload: `dpi scale unlimited stylesheet high_bitdepth ${LOAD_OPTIONS}`,
    tiffload: `page n autorotate subifd unlimited ${LOAD_OPTIONS}`,
    uhdrload: `shrink ${LOAD_OPTIONS}`,
    vipsload: LOAD_OPTIONS,
    webpload: `page n scale ${LOAD_OPTIONS}`,
    csvsave: `separator ${SAVE_OPTIONS}`,
    gifsave: `dither effort bitdepth interframe_maxerror reuse interpalette_maxerror interlace keep_duplicate_frames ${SAVE_OPTIONS}`,
    heifsave: `Q bitdepth lossless compression effort subsample_mode encoder tune options ${SAVE_OPTIONS}`,
    jpegsave: `Q optimize_coding interlace trellis_quant overshoot_deringing optimize_scans quant_table subsample_mode restart_interval ${SAVE_OPTIONS}`,
    jxlsave: `tier distance effort lossless Q bitdepth interlace progressive ${SAVE_OPTIONS}`,
    matrixsave: SAVE_OPTIONS,
    pngsave: `compression interlace filter palette Q dither bitdepth effort ${SAVE_OPTIONS}`,
    ppmsave: `format ascii bitdepth ${SAVE_OPTIONS}`,
    qoisave: SAVE_OPTIONS,
    radsave: SAVE_OPTIONS,
    rawsave: SAVE_OPTIONS,
    tiffsave: `compression Q predictor tile tile_width tile_height pyramid miniswhite bitdepth resunit xres yres bigtiff properties region_shrink level lossless depth subifd premultiply ${SAVE_OPTIONS}`,
    uhdrsave: `Q gainmap_scale_factor peak_brightness max_content_boost optimize_coding interlace subsample_mode trellis_quant overshoot_deringing optimize_scans quant_table restart_interval ${SAVE_OPTIONS}`,
    vipssave: SAVE_OPTIONS,
    webpsave: `Q lossless exact preset smart_subsample near_lossless alpha_q min_size kmin kmax effort target_size mixed smart_deblock passes ${SAVE_OPTIONS}`,
  }).map(([operation, names]) => [operation, names.split(" ")]),
);

const SAVER_SUFFIXES: Record<string, string> = {
  ".csv": "csvsave",
  ".gif": "gifsave",
  ".heic": "heifsave",
  ".heif": "heifsave",
  ".avif": "heifsave",
  ".jpg": "jpegsave",
  ".jpeg": "jpegsave",
  ".jpe": "jpegsave",
  ".jxl": "jxlsave",
  ".mat": "matrixsave",
  ".png": "pngsave",
  ".ppm": "ppmsave",
  ".pgm": "ppmsave",
  ".pbm": "ppmsave",
  ".pfm": "ppmsave",
  ".pnm": "ppmsave",
  ".qoi": "qoisave",
  ".hdr": "radsave",
  ".tif": "tiffsave",
  ".tiff": "tiffsave",
  ".v": "vipssave",
  ".vips": "vipssave",
  ".webp": "webpsave",
};

function isVipsForeignLoadUnknown(error: unknown): boolean {
  return (
    error instanceof WebAssembly.Exception &&
    String((error as { message?: unknown }).message).includes("is not a known file format")
  );
}

function vipsForeignLoadMagick(
  filename: string,
  { page = 0, n = 1, density = null }: Options = {},
  error: unknown,
): Image {
  if (magickloadBlocked) throw error;
  const tempfile = Tempfile.new(["magickload", ".png"]);
  try {
    const args = density != null ? ["-density", String(density)] : [];
    const first = Number(page);
    const pages = Number(n) === -1 ? `${first}-` : `${first}-${first + Number(n) - 1}`;
    for (const cmd of ["magick", "convert"]) {
      const {
        status,
        error: spawnError,
        stdout,
        stderr,
      } = getChildProcess().spawnSync(cmd, [
        ...args,
        `${filename}[${pages}]`,
        "-print",
        "%h",
        "-append",
        `png:${tempfile.path()!}`,
      ]);
      if (spawnError !== undefined) continue;
      if (status !== 0) {
        const message = `${String((error as { message?: unknown }).message)}\n${String(stderr ?? "").trim()}`;
        Object.defineProperty(error, "message", { value: message, configurable: true });
        throw error;
      }
      const image = vips.Image.newFromFile(tempfile.path()!).copyMemory();
      image.setString("vips-loader", "magickload");
      const pageHeight = parseInt(String(stdout), 10);
      if (pageHeight > 0 && pageHeight < image.height) image.setInt("page-height", pageHeight);
      return image;
    }
    throw error;
  } finally {
    tempfile.closeBang();
  }
}

function vipsImageNewFromFile(filename: string, options: Options = {}): Image {
  try {
    return vips.Image.newFromFile(filename, options);
  } catch (error) {
    if (!isVipsForeignLoadUnknown(error)) throw error;
    return vipsForeignLoadMagick(filename, options, error);
  }
}

function vipsForeignFindLoad(filename: string): string | null {
  try {
    const loader = vips.Image.newFromFile(filename).getString("vips-loader");
    return Object.hasOwn(INTROSPECT_OPTIONAL_INPUT, loader) ? loader : null;
  } catch (error) {
    if (isVipsForeignLoadUnknown(error)) return "magickload";
    if (error instanceof WebAssembly.Exception) return null;
    throw error;
  }
}

function vipsForeignFindSave(filename: string): string | null {
  const suffix = /\.[^./[]*(?=(\[.*\])?$)/.exec(filename)?.[0].toLowerCase() ?? "";
  return SAVER_SUFFIXES[suffix] ?? null;
}

function imageSet(image: Image, name: string, value: unknown): void {
  imageSetType(image, image.getTypeof(name), name, value);
}

function imageSetType(image: Image, gtype: number, name: string, value: unknown): void {
  switch (gtype) {
    case vips.Utils.typeFromName("gint"):
      return image.setInt(name, value as number);
    case vips.Utils.typeFromName("gdouble"):
      return image.setDouble(name, value as number);
    case vips.Utils.typeFromName("gchararray"):
    case vips.Utils.typeFromName("VipsRefString"):
      return image.setString(name, value as string);
    case vips.Utils.typeFromName("VipsBlob"):
      return image.setBlob(
        name,
        typeof value === "string" ? new TextEncoder().encode(value) : (value as Uint8Array),
      );
    case vips.Utils.typeFromName("VipsArrayInt"):
      return image.setArrayInt(name, value as number[]);
    case vips.Utils.typeFromName("VipsArrayDouble"):
      return image.setArrayDouble(name, value as number[]);
    case vips.Utils.typeFromName("VipsImage"):
      return image.setImage(name, value as Image);
    default:
      warn(`unimplemented gtype for set: ${gtype}`);
  }
}

export class Processor extends BaseProcessor {
  declare readonly image: Image | string;

  static {
    this.accumulator("image", vips.Image);
  }

  static SHARPEN_MASK = vips.Image.newFromArray(
    [
      [-1, -1, -1],
      [-1, 32, -1],
      [-1, -1, -1],
    ] as unknown as number[],
    24,
  );

  /** @inventedArm delete — PERMANENT */
  static loadImage(
    pathOrImage: string | Image,
    { loader = null, autorot = true, ...options }: Options = {},
  ): Image {
    let image: Image;
    if (pathOrImage instanceof vips.Image) {
      image = pathOrImage;
    } else {
      const path = pathOrImage;

      if (loader != null && loader !== false) {
        image = rbFSend(vips.Image, `${loader}load`, path, options) as Image;
      } else {
        options = Processor.Utils.selectValidLoaderOptions(path, options);
        image = vipsImageNewFromFile(path, options);
      }
    }

    if (autorot != null && autorot !== false && !Object.hasOwn(options, "autorotate")) {
      const loaded = image;
      image = image.autorot();
      if (loaded !== pathOrImage) loaded.delete();
    }
    return image;
  }

  static isSupportsResizeOnLoad(): boolean {
    return true;
  }

  static saveImage(
    image: Image,
    path: string,
    { saver = null, quality = null, ...options }: Options = {},
  ): unknown {
    if (quality != null && quality !== false) options.Q = quality;

    if (saver != null && saver !== false) {
      return rbFSend(image, `${saver}save`, path, options);
    } else {
      options = Processor.Utils.selectValidSaverOptions(path, options);
      return image.writeToFile(path, options);
    }
  }

  resizeToLimit(width: number | null, height: number | null, options: Options = {}): Image {
    [width, height] = this.defaultDimensions(width, height);
    return this.thumbnail(width, height, { size: "down", ...options });
  }

  resizeToFit(width: number | null, height: number | null, options: Options = {}): Image {
    [width, height] = this.defaultDimensions(width, height);
    return this.thumbnail(width, height, options);
  }

  resizeToFill(width: number, height: number, options: Options = {}): Image {
    return this.thumbnail(width, height, { crop: "centre", ...options });
  }

  /**
   * @missingRailsArgs gravity — PERMANENT
   * @inventedArm delete — PERMANENT
   */
  resizeAndPad(
    width: number,
    height: number,
    {
      gravity = "centre",
      extend = null,
      background = null,
      alpha = null,
      ...options
    }: Options = {},
  ): Image {
    let image = this.thumbnail(width, height, options);
    if (alpha != null && alpha !== false && !image.hasAlpha()) {
      const thumbnail = image;
      image = addAlpha(image);
      thumbnail.delete();
    }
    const padded = image.gravity(gravity as string, width, height, {
      ...(extend != null ? { extend: extend as string } : {}),
      ...(background != null ? { background: background as number[] } : {}),
    });
    image.delete();
    return padded;
  }

  /** @inventedArm delete — PERMANENT */
  resizeToCover(width: number, height: number, options: Options = {}): Image {
    const image =
      typeof this.image === "string"
        ? (this.constructor as typeof Processor).loadImage(this.image)
        : this.image;

    const imageRatio = image.width / image.height;
    const thumbnailRatio = width / height;
    if (image !== this.image) image.delete();

    if (imageRatio > thumbnailRatio) {
      width = MAX_COORD;
    } else {
      height = MAX_COORD;
    }

    return this.thumbnail(width, height, { ...options, crop: "none" });
  }

  rotate(degrees: number, options: Options = {}): Image {
    const image = this.image as Image;
    if ([90, 180, 270].includes(degrees) && Object.keys(options).length === 0) {
      const rotCommand = `rot${degrees}` as "rot90" | "rot180" | "rot270";
      return image[rotCommand]();
    } else {
      return image.similarity({ angle: degrees, ...options });
    }
  }

  /** @inventedArm delete — PERMANENT */
  composite(
    overlay: unknown,
    _mode: unknown = null,
    { mode = "over", gravity = "north-west", offset = null, ...options }: Options = {},
  ): Image {
    if (_mode != null && typeof _mode === "object" && !Array.isArray(_mode)) {
      const modeOptions: Options = _mode as Options;
      ({ mode = "over", gravity = "north-west", offset = null, ...options } = modeOptions);
      _mode = null;
    }
    const image = this.image as Image;

    if (_mode != null && _mode !== false) {
      const overlays = (Array.isArray(overlay) ? overlay : [overlay]).map((object) =>
        this.convertToImage(object, "overlay"),
      );

      const composited = image.composite(
        overlays,
        _mode as Parameters<Image["composite"]>[1],
        options,
      );
      overlays.forEach((object, index) => {
        if (object !== (Array.isArray(overlay) ? overlay[index] : overlay)) object.delete();
      });
      return composited;
    }

    let overlayImage = this.convertToImage(overlay, "overlay");
    const superseded: Image[] = [];
    if (!overlayImage.hasAlpha()) {
      superseded.push(overlayImage);
      overlayImage = addAlpha(overlayImage);
    }

    if (offset != null && offset !== false) {
      const opposite: Record<string, string> = {
        north: "south",
        south: "north",
        east: "west",
        west: "east",
      };
      const oppositeGravity = String(gravity).replace(/\w+/g, (word) => opposite[word] ?? "");
      const [x, y] = offset as [number, number];
      superseded.push(overlayImage);
      overlayImage = overlayImage.gravity(
        oppositeGravity,
        overlayImage.width + x,
        overlayImage.height + y,
      );
    }

    superseded.push(overlayImage);
    overlayImage = overlayImage.gravity(gravity as string, image.width, image.height);

    const composited = image.composite(
      [overlayImage],
      mode as Parameters<Image["composite"]>[1],
      options,
    );
    for (const intermediate of [...superseded, overlayImage]) {
      if (intermediate !== overlay) intermediate.delete();
    }
    return composited;
  }

  set(...args: [string, unknown]): Image {
    const image = this.image as Image;
    imageSet(image, ...args);
    return image;
  }

  setType(...args: [number, string, unknown]): Image {
    const image = this.image as Image;
    imageSetType(image, ...args);
    return image;
  }

  setValue(...args: [string, unknown]): Image {
    const image = this.image as Image;
    imageSet(image, ...args);
    return image;
  }

  remove(...args: Parameters<Image["remove"]>): Image {
    const image = this.image as Image;
    image.remove(...args);
    return image;
  }

  /**
   * @internal
   * @inventedArm delete — PERMANENT
   */
  private thumbnail(
    width: number,
    height: number,
    { sharpen = Processor.SHARPEN_MASK, ...options }: Options = {},
  ): Image {
    let image: Image;
    if (typeof this.image === "string") {
      image = vips.Image.thumbnail(this.image, width, { height, ...options });
    } else {
      const noRotate = atLeastLibvips(8, 8) ? { no_rotate: true } : { auto_rotate: false };
      options = { ...noRotate, ...options };

      image = this.image.thumbnailImage(width, { height, ...options });
    }

    if (sharpen != null && sharpen !== false) {
      const thumbnail = image;
      image = image.conv(sharpen as Image, { precision: "integer" });
      thumbnail.delete();
    }
    return image;
  }

  /** @internal */
  private defaultDimensions(width: number | null, height: number | null): [number, number] {
    if (width == null && height == null) {
      throw new Error("either width or height must be specified");
    }

    return [width ?? MAX_COORD, height ?? MAX_COORD];
  }

  /** @internal */
  private convertToImage(object: unknown, name: string): Image {
    if (object instanceof vips.Image) return object;

    let path: string;
    if (typeof object === "string") {
      path = object;
    } else if (rbObjRespondTo(object, "toPath")) {
      path = (object as { toPath(): string }).toPath();
    } else if (rbObjRespondTo(object, "path")) {
      path = (object as { path(): string }).path();
    } else {
      throw new ArgumentError(
        `${name} must be a Vips::Image, String, Pathname, or respond to #path`,
      );
    }

    return vipsImageNewFromFile(path);
  }

  static Utils = {
    selectValidLoaderOptions(sourcePath: string, options: Options): Options {
      const loader = vipsForeignFindLoad(sourcePath);
      return loader != null ? Processor.Utils.selectValidOptions(loader, options) : options;
    },

    selectValidSaverOptions(destinationPath: string, options: Options): Options {
      const saver = vipsForeignFindSave(destinationPath);
      return saver != null ? Processor.Utils.selectValidOptions(saver, options) : options;
    },

    selectValidOptions(operationName: string, options: Options): Options {
      const operationOptions = INTROSPECT_OPTIONAL_INPUT[operationName];

      return Object.fromEntries(
        Object.entries(options).filter(([name]) => operationOptions.includes(name)),
      );
    },
  };
}

export const Vips = {
  ...Chainable,
  Processor,

  isValidImage(file: { path(): string }): boolean {
    try {
      vipsImageNewFromFile(file.path(), { access: "sequential" }).avg();
      return true;
    } catch (error) {
      if (error instanceof WebAssembly.Exception) return false;
      throw error;
    }
  },
} as ChainableHost & {
  Processor: typeof Processor;
  isValidImage(file: { path(): string }): boolean;
};

chainableProxy(Vips);
ImageProcessing.Vips = Vips;
