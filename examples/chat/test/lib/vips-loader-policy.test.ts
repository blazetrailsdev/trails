import { describe, expect, it, type TestContext } from "vitest";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { foreignFindLoad, vips } from "@blazetrails/image-processing/vips";
import { Tempfile } from "@blazetrails/ruby-compat";
import { useTestCase } from "../test-helper.ts";

/** wasm-vips raises `Vips::Error` as the C++ exception itself. */
const VipsError = (WebAssembly as unknown as { Exception: new () => Error }).Exception;

const b = (bytes: string): Uint8Array => Buffer.from(bytes, "latin1");

const FTYP_AVIF = b("\x00\x00\x00\x1cftypavif\x00\x00\x00\x00avifmif1miaf");
const FTYP_HEIC = b("\x00\x00\x00\x1cftypheic\x00\x00\x00\x00heicmif1miaf");
const BMP = b("BM" + "\x00".repeat(8) + "\x36\x00\x00\x00" + "\x00".repeat(40));
const PSD = b("8BPS" + "\x00\x01" + "\x00".repeat(26));
const ICO = b("\x00\x00\x01\x00\x01\x00" + "\x00".repeat(16));
const SVG = b('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>');

async function assertLoaderBlocked(
  { skip }: TestContext,
  operation: string,
  extension: string,
): Promise<void> {
  await Tempfile.create(["blocked_loader", extension], undefined, async (file) => {
    file.binmode();
    file.write("not an image");
    file.flush();

    const load = (vips.Image as unknown as Record<string, (path: string) => unknown>)[operation];
    if (load === undefined) skip(`libvips does not support ${operation} on this system`);

    const error = await assertRaises([VipsError], {}, () => load(file.path()!));
    expect(String(error.message)).toMatch(new RegExp(`^${operation}: operation is blocked$`, "m"));
  });
}

function encode(ext: string): Uint8Array {
  return vips.Image.black(8, 8).add(128).cast("uchar").writeToBuffer(`.${ext}`);
}

async function loaderFor(bytes: Uint8Array): Promise<string | null> {
  return await Tempfile.create(["loader_probe", ".img"], undefined, (file) => {
    file.binmode();
    file.write(bytes);
    file.flush();
    return foreignFindLoad(file.path()!);
  });
}

describe("VipsLoaderPolicyTest", () => {
  useTestCase();

  it("loads PNG", async () => {
    expect(await loaderFor(encode("png"))).toBe("VipsForeignLoadPngFile");
  });

  it("loads GIF", async () => {
    expect(await loaderFor(encode("gif"))).toBe("VipsForeignLoadNsgifFile");
  });

  it("loads JPEG", async () => {
    expect(await loaderFor(encode("jpg"))).toBe("VipsForeignLoadJpegFile");
  });

  it("loads TIFF", async () => {
    expect(await loaderFor(encode("tif"))).toBe("VipsForeignLoadTiffFile");
  });

  it("loads WebP", async () => {
    expect(await loaderFor(encode("webp"))).toBe("VipsForeignLoadWebpFile");
  });

  it("loads AVIF", async () => {
    expect(await loaderFor(FTYP_AVIF)).toBe("VipsForeignLoadHeifFile");
  });

  it("loads HEIC", async () => {
    expect(await loaderFor(FTYP_HEIC)).toBe("VipsForeignLoadHeifFile");
  });

  it("denies BMP through magickload", async () => {
    expect(await loaderFor(BMP)).toBeNull();
  });

  it("denies PSD through magickload", async () => {
    expect(await loaderFor(PSD)).toBeNull();
  });

  it("denies ICO through magickload", async () => {
    expect(await loaderFor(ICO)).toBeNull();
  });

  it("denies SVG through svgload", async () => {
    expect(await loaderFor(SVG)).toBeNull();
  });

  it("denies OpenSlide files through openslideload", async (ctx) => {
    await assertLoaderBlocked(ctx, "openslideload", ".svs");
  });

  it("denies FITS files through fitsload", async (ctx) => {
    await assertLoaderBlocked(ctx, "fitsload", ".fits");
  });

  it("denies MATLAB files through matload", async (ctx) => {
    await assertLoaderBlocked(ctx, "matload", ".mat");
  });

  it("denies NIFTI files through niftiload", async (ctx) => {
    await assertLoaderBlocked(ctx, "niftiload", ".nii");
  });

  it("denies RAW files through dcrawload", async (ctx) => {
    await assertLoaderBlocked(ctx, "dcrawload", ".raw");
  });

  it("denies VIPS files through vipsload", async (ctx) => {
    await assertLoaderBlocked(ctx, "vipsload", ".vips");
  });
});
