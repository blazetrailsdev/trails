import { pack, unpack } from "@blazetrails/ruby-compat/array";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { forceEncoding, rbObjEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { describe, expect, it } from "vitest";
import {
  COMPRESSED_CONTENT,
  COMPRESSION_DEFAULT,
  CRCMismatch,
  Chunk,
  Datastream,
  InvalidUTF8,
  SignatureMismatch,
  UNCOMPRESSED_CONTENT,
  UnitsUnknown,
} from "../lib/chunky-png.js";
import { resourceFile, serializedChunk } from "./spec-helper.js";

describe("ChunkyPNG::Datastream", () => {
  describe(".from_io", () => {
    it("should raise an error when loading a file with a bad signature", async () => {
      const filename = resourceFile("damaged_signature.png");
      await expect(Datastream.fromFile(filename)).rejects.toThrow(SignatureMismatch);
    });

    it("should raise an error if the CRC of a chunk is incorrect", async () => {
      const filename = resourceFile("damaged_chunk.png");
      await expect(Datastream.fromFile(filename)).rejects.toThrow(CRCMismatch);
    });

    it("should raise an error for a stream that is too short", () => {
      const stream = new StringIO<Uint8Array>(new Uint8Array(0));
      expect(() => Datastream.fromIo(stream)).toThrow(SignatureMismatch);
    });

    it("should read a stream with trailing data without failing", async () => {
      const filename = resourceFile("trailing_bytes_after_iend_chunk.png");
      const image = await Datastream.fromFile(filename);
      expect(image).toBeExactInstanceOf(Datastream);
    });
  });

  describe("#metadata", () => {
    it("should load uncompressed tXTt chunks correctly", async () => {
      const filename = resourceFile("text_chunk.png");
      const ds = await Datastream.fromFile(filename);
      expect(ds.metadata()["Title"]).toBe("My amazing icon!");
      expect(ds.metadata()["Author"]).toBe("Willem van Bergen");
    });

    it("should load compressed zTXt chunks correctly", async () => {
      const filename = resourceFile("ztxt_chunk.png");
      const ds = await Datastream.fromFile(filename);
      expect(ds.metadata()["Title"]).toBe("PngSuite");
      expect(ds.metadata()["Copyright"]).toBe("Copyright Willem van Schaik, Singapore 1995-96");
    });

    it("ignores iTXt chunks", async () => {
      const filename = resourceFile("itxt_chunk.png");
      const ds = await Datastream.fromFile(filename);
      expect(ds.metadata()).toBeEmpty();
    });
  });

  describe("#physical_chunk", () => {
    it("should read and write pHYs chunks correctly", async () => {
      const filename = resourceFile("clock.png");
      let ds = await Datastream.fromFile(filename);
      expect(ds.physicalChunk!.unit).toBe("meters");
      expect(Math.round(ds.physicalChunk!.dpix())).toBe(72);
      expect(Math.round(ds.physicalChunk!.dpiy())).toBe(72);
      ds = Datastream.fromBlob(ds.toBlob());
      expect(ds.physicalChunk).not.toBeNull();
    });

    it("should raise ChunkyPNG::UnitsUnknown if we request dpi but the units are unknown", () => {
      const physicalChunk = new Chunk.Physical(2835, 2835, "unknown");
      expect(() => physicalChunk.dpix()).toThrow(UnitsUnknown);
      expect(() => physicalChunk.dpiy()).toThrow(UnitsUnknown);
    });
  });

  describe("#iTXt_chunk", () => {
    it("should read iTXt chunks correctly", async () => {
      const filename = resourceFile("itxt_chunk.png");
      const ds = await Datastream.fromFile(filename);
      const intTextChunks = ds
        .chunks()
        .toA()
        .filter((chunk) => chunk instanceof Chunk.InternationalText);
      expect(intTextChunks.length).toBe(2);

      const coachUk = intTextChunks.find((chunk) => chunk.languageTag === "en-gb");
      const coachUs = intTextChunks.find((chunk) => chunk.languageTag === "en-us");
      expect(coachUk).toBeDefined();
      expect(coachUs).toBeDefined();

      expect(coachUk!.keyword).toBe("coach");
      expect(coachUk!.text).toBe(
        "bus with of higher standard of comfort, usually chartered or used for longer journeys",
      );
      expect(coachUk!.translatedKeyword).toBe("bus");
      expect(coachUk!.compressed).toBe(UNCOMPRESSED_CONTENT);
      expect(coachUk!.compression).toBe(COMPRESSION_DEFAULT);

      expect(coachUs!.keyword).toBe("coach");
      expect(coachUs!.text).toBe(
        "US extracurricular sports teacher at a school (UK: PE teacher) lowest class on a passenger aircraft (UK: economy)",
      );
      expect(coachUs!.translatedKeyword).toBe("trainer");
      expect(coachUs!.compressed).toBe(COMPRESSED_CONTENT);
      expect(coachUs!.compression).toBe(COMPRESSION_DEFAULT);
    });

    it("should write iTXt chunks correctly", () => {
      const expectedHex = [
        "0000",
        "001d",
        "6954",
        "5874",
        "436f",
        "6d6d",
        "656e",
        "7400",
        "0000",
        "0000",
        "4372",
        "6561",
        "7465",
        "6420",
        "7769",
        "7468",
        "2047",
        "494d",
        "5064",
        "2e65",
        "07",
      ].join("");
      const stream = new StringIO<Uint8Array>(new Uint8Array(0));
      const itext = new Chunk.InternationalText("Comment", "Created with GIMP");
      itext.write(stream);
      const generatedHex = (unpack(stream.string(), "H*") as string[]).join("");

      expect(generatedHex).toBe(expectedHex);
    });

    it("should handle incorrect UTF-8 encoding in iTXt chunks", () => {
      const incorrectTextEncoding = pack(
        [
          0, 0, 0, 14, 105, 84, 88, 116, 67, 111, 109, 109, 101, 110, 116, 0, 0, 0, 0, 0, 195, 40,
          17, 87, 97, 213,
        ],
        "C*",
      );
      const incorrectTranslatedKeywordEncoding = pack(
        [
          0, 0, 0, 19, 105, 84, 88, 116, 67, 111, 109, 109, 101, 110, 116, 0, 0, 0, 0, 226, 130, 40,
          0, 116, 101, 115, 116, 228, 53, 113, 182,
        ],
        "C*",
      );

      expect(() => Chunk.read(new StringIO<Uint8Array>(incorrectTextEncoding))).toThrow(
        InvalidUTF8,
      );
      expect(() =>
        Chunk.read(new StringIO<Uint8Array>(incorrectTranslatedKeywordEncoding)),
      ).toThrow(InvalidUTF8);
    });

    it("should handle UTF-8 in iTXt compressed chunks correctly", () => {
      const parsed = serializedChunk(
        new Chunk.InternationalText("Comment", "✨", "", "💩", COMPRESSED_CONTENT),
      ) as Chunk.InternationalText;

      expect(parsed.text).toBe("✨");
      expect(rbObjEncoding(parsed.text)).toBe(Encoding.UTF_8);

      expect(parsed.translatedKeyword).toBe("💩");
      expect(rbObjEncoding(parsed.translatedKeyword)).toBe(Encoding.UTF_8);
    });

    it("should handle UTF-8 in iTXt chunks correctly", () => {
      const parsed = serializedChunk(
        new Chunk.InternationalText("Comment", "✨", "", "💩"),
      ) as Chunk.InternationalText;

      expect(parsed.text).toBe("✨");
      expect(rbObjEncoding(parsed.text)).toBe(Encoding.UTF_8);

      expect(parsed.translatedKeyword).toBe("💩");
      expect(rbObjEncoding(parsed.translatedKeyword)).toBe(Encoding.UTF_8);
    });

    it("should transform non UTF-8 iTXt fields to UTF-8 on write", () => {
      const parsed = serializedChunk(
        new Chunk.InternationalText(
          "Comment",
          forceEncoding(new Uint8Array([0xae]), "Windows-1252"),
          "",
          forceEncoding(new Uint8Array([0x83]), "Windows-1252"),
        ),
      ) as Chunk.InternationalText;

      expect(parsed.text).toBe("®");
      expect(rbObjEncoding(parsed.text)).toBe(Encoding.UTF_8);

      expect(parsed.translatedKeyword).toBe("ƒ");
      expect(rbObjEncoding(parsed.translatedKeyword)).toBe(Encoding.UTF_8);
    });
  });
});
