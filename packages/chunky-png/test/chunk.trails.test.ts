import { pack } from "@blazetrails/ruby-compat/array";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { Zlib } from "@blazetrails/ruby-compat/zlib";
import { describe, expect, it } from "vitest";
import { ChunkyPNG, Chunk } from "../lib/chunky-png.js";

function roundTrip(chunk: Chunk.Base): Chunk.Base {
  const io = new StringIO<Uint8Array>();
  io.setEncoding("ASCII-8BIT");
  chunk.write(io);
  io.rewind();
  return Chunk.read(io);
}

describe("ChunkyPNG::Chunk (trails)", () => {
  it("reads back every chunk type it writes", () => {
    const header = roundTrip(new Chunk.Header({ width: 3, height: 4 })) as Chunk.Header;
    expect(header).toBeInstanceOf(Chunk.Header);
    expect([header.width, header.height, header.depth]).toEqual([3, 4, 8]);

    expect(roundTrip(new Chunk.End())).toBeInstanceOf(Chunk.End);

    const text = roundTrip(new Chunk.Text("Title", "Hello")) as Chunk.Text;
    expect([text.keyword, text.value]).toEqual(["Title", "Hello"]);

    const ztext = roundTrip(roundTrip(new Chunk.CompressedText("Commént", "zippé"))) as Chunk.Text;
    expect([ztext.keyword, ztext.value]).toEqual(["Commént", "zippé"]);

    const ntext = roundTrip(roundTrip(new Chunk.Text("Tïtle", "héllo"))) as Chunk.Text;
    expect([ntext.keyword, ntext.value]).toEqual(["Tïtle", "héllo"]);

    const generic = roundTrip(new Chunk.Generic("abCD", "xyz"));
    expect(generic).toBeInstanceOf(Chunk.Generic);
    expect(generic.type).toBe("abCD");
  });

  it("raises on a CRC mismatch and a short read", () => {
    expect(() => Chunk.verifyCrcBang("IEND", "", 0)).toThrow(ChunkyPNG.CRCMismatch);
    const io = new StringIO<Uint8Array>(new Uint8Array(3));
    expect(() => Chunk.readBytes(io, 8)).toThrow(ChunkyPNG.ExpectationFailed);
  });

  it("reads palette alpha, truecolor and grayscale transparency entries", () => {
    const palette = new Chunk.Transparency("tRNS", new Uint8Array([0, 128, 255]));
    expect(palette.paletteAlphaChannel()).toEqual([0, 128, 255]);
    const truecolor = new Chunk.Transparency("tRNS", pack([0x1234, 0xff00, 0x0101], "nnn"));
    expect(truecolor.truecolorEntry(16)).toBe(ChunkyPNG.Color.rgb(0x12, 0xff, 0x01));
    const gray = new Chunk.Transparency("tRNS", pack([0x5], "n"));
    expect(gray.grayscaleEntry(4)).toBe(ChunkyPNG.Color.grayscale(0x55));
  });

  it("combines image data chunks", () => {
    const deflated = Zlib.Deflate.deflate(new Uint8Array([1, 2, 3, 4, 5]));
    const chunks = [
      new Chunk.ImageData("IDAT", deflated.slice(0, 3)),
      new Chunk.ImageData("IDAT", deflated.slice(3)),
    ];
    expect(Array.from(Chunk.ImageData.combineChunks(chunks))).toEqual([1, 2, 3, 4, 5]);
  });

  it("reads and writes physical dimensions", () => {
    const phys = roundTrip(new Chunk.Physical(2835, 2835, "meters")) as Chunk.Physical;
    expect(phys.unit).toBe("meters");
    expect(phys.dpix()).toBeCloseTo(72.009);
    expect(phys.dpiy()).toBeCloseTo(72.009);
    phys.setPpux(1);
    phys.setPpuy(2);
    phys.setUnit("unknown");
    expect([phys.ppux, phys.ppuy]).toEqual([1, 2]);
    expect(() => phys.dpix()).toThrow(ChunkyPNG.UnitsUnknown);
    expect(() => new Chunk.Physical(1, 1, "inches" as "meters")).toThrow(
      "unit must be either :meters or :unknown",
    );
  });

  it("reads and writes international text", () => {
    const itxt = new Chunk.InternationalText("Title", "héllo", "fr", "Titré");
    itxt.setCompressed(ChunkyPNG.COMPRESSED_CONTENT);
    itxt.setLanguageTag("fr-FR");
    itxt.setTranslatedKeyword("Titre");
    itxt.setText("bonjour é");
    const read = roundTrip(roundTrip(itxt)) as Chunk.InternationalText;
    expect(read).toBeInstanceOf(Chunk.InternationalText);
    expect([read.keyword, read.text, read.languageTag, read.translatedKeyword]).toEqual([
      "Title",
      "bonjour é",
      "fr-FR",
      "Titre",
    ]);
    expect(read.compressed).toBe(ChunkyPNG.COMPRESSED_CONTENT);

    const bad = pack(["k", 0, 0, "", ""], "Z*CCZ*Z*");
    const content = new Uint8Array([...bad, 0xff]);
    expect(() => Chunk.InternationalText.read("iTXt", content)).toThrow(ChunkyPNG.InvalidUTF8);
  });
});
