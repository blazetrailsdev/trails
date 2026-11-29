import { describe, expect, it } from "vitest";
import { QRCode } from "../../lib/rqrcode-core.js";

describe("OutputVerificationTest", () => {
  it("module count matches version formula", () => {
    for (const version of [1, 2, 5, 10, 20, 30, 40]) {
      const qr = new QRCode("test", { size: version });
      const expectedSize = version * 4 + 17;
      expect(
        qr.moduleCount,
        `Version ${version} should have module_count of ${expectedSize}`,
      ).toEqual(expectedSize);
      expect(qr.modules.length, `Version ${version} should have ${expectedSize} rows`).toEqual(
        expectedSize,
      );
      qr.modules.forEach((row, i) => {
        expect(
          row.length,
          `Version ${version}, row ${i} should have ${expectedSize} columns`,
        ).toEqual(expectedSize);
      });
    }
  });

  it("modules contain only boolean values", () => {
    const qr = new QRCode("test data", { size: 5 });
    qr.modules.forEach((row, r) => {
      row.forEach((col, c) => {
        expect(
          [true, false].includes(col!),
          `Module at [${r}][${c}] should be boolean, got ${col}`,
        ).toBeTruthy();
      });
    });
  });

  it("checked method returns boolean", () => {
    const qr = new QRCode("hello");
    for (let row = 0; row < qr.moduleCount; row++) {
      for (let col = 0; col < qr.moduleCount; col++) {
        const result = qr.isChecked(row, col);
        expect(
          [true, false].includes(result!),
          `checked?(${row}, ${col}) should return boolean`,
        ).toBeTruthy();
      }
    }
  });

  it("to s output dimensions", () => {
    const qr = new QRCode("test", { size: 3 });
    const output = qr.toString();
    const lines = output.split("\n");

    expect(lines.length, "to_s should produce module_count lines").toEqual(qr.moduleCount);
    lines.forEach((line, i) => {
      expect(line.length, `Line ${i} should have module_count characters`).toEqual(qr.moduleCount);
    });
  });

  it("to s with quiet zone", () => {
    const qr = new QRCode("test", { size: 2 });

    for (const zoneSize of [1, 2, 4]) {
      const output = qr.toString({ quietZoneSize: zoneSize, dark: "x", light: " " });
      const lines = output.split("\n");

      const expectedLineCount = qr.moduleCount + zoneSize * 2;

      expect(
        lines.length,
        `With quiet_zone_size=${zoneSize}, should have ${expectedLineCount} lines`,
      ).toEqual(expectedLineCount);

      for (let i = 0; i < zoneSize; i++) {
        expect(
          lines[i].trim() === "",
          `Top quiet zone row ${i} should be all light characters`,
        ).toBeTruthy();
      }

      for (let i = 0; i < zoneSize; i++) {
        const rowIdx = lines.length - zoneSize + i;
        expect(
          lines[rowIdx].trim() === "",
          `Bottom quiet zone row ${rowIdx} should be all light characters`,
        ).toBeTruthy();
      }

      const contentStart = zoneSize;
      const contentEnd = lines.length - zoneSize - 1;
      for (let rowIdx = contentStart; rowIdx <= contentEnd; rowIdx++) {
        const line = lines[rowIdx];
        expect(
          line.startsWith(" ".repeat(zoneSize)),
          `Content row ${rowIdx} should start with ${zoneSize} spaces`,
        ).toBeTruthy();
      }
    }
  });

  it("to s with custom characters", () => {
    const qr = new QRCode("test", { size: 1 });

    const output1 = qr.toString({ dark: "#", light: "." });
    expect(output1.includes("#"), "Output should contain dark character #").toBeTruthy();
    expect(output1.includes("."), "Output should contain light character .").toBeTruthy();
    expect(output1.includes("x"), "Output should not contain default dark character").toBeFalsy();

    const output2 = qr.toString({ dark: "██", light: "  " });
    const lines = output2.split("\n");
    lines.forEach((line) => {
      expect(line.length, "Multi-char output should double the line length").toEqual(
        qr.moduleCount * 2,
      );
    });
  });

  it("cross version consistency for same data", () => {
    const data = "https://github.com/whomwah/rqrcode_core";
    const levels = ["l", "m", "q", "h"];

    for (const level of levels) {
      const qr = new QRCode(data, { level });

      expect(qr.version >= 1, "Version should be at least 1").toBeTruthy();
      expect(qr.version <= 40, "Version should not exceed 40").toBeTruthy();
      expect(qr.errorCorrectionLevel(), "Error correction level should match requested").toEqual(
        level,
      );

      expect(qr.modules.length > 0, "Should have modules").toBeTruthy();
      expect(
        qr.moduleCount === qr.modules.length,
        "module_count should match modules array size",
      ).toBeTruthy();
    }
  });

  it("version attribute matches requested size", () => {
    for (const size of [1, 5, 10, 15, 25, 40]) {
      const qr = new QRCode("test", { size });
      expect(qr.version, "version attribute should match requested size").toEqual(size);
    }
  });

  it("error correction level attribute", () => {
    const data = "test";

    for (const [input, expected] of Object.entries({ l: "l", m: "m", q: "q", h: "h" })) {
      const qr = new QRCode(data, { level: input });
      expect(qr.errorCorrectionLevel(), `Should return ${expected} for level ${input}`).toEqual(
        expected,
      );
    }
  });

  it("same input produces consistent output", () => {
    const data = "consistency test";

    const qr1 = new QRCode(data, { size: 3, level: "h" });
    const qr2 = new QRCode(data, { size: 3, level: "h" });

    expect(qr2.modules, "Same input should produce identical modules").toEqual(qr1.modules);
    expect(qr2.toString(), "Same input should produce identical string output").toEqual(
      qr1.toString(),
    );
  });

  it("different levels produce different outputs", () => {
    const data = "test data";

    const qrL = new QRCode(data, { size: 3, level: "l" });
    const qrM = new QRCode(data, { size: 3, level: "m" });
    const qrQ = new QRCode(data, { size: 3, level: "q" });
    const qrH = new QRCode(data, { size: 3, level: "h" });

    expect(qrM.modules).not.toEqual(qrL.modules);
    expect(qrQ.modules).not.toEqual(qrL.modules);
    expect(qrH.modules).not.toEqual(qrL.modules);
    expect(qrQ.modules).not.toEqual(qrM.modules);
  });

  it("inspect output format", () => {
    const qr = new QRCode("test", { size: 4, level: "h" });
    const inspectStr = qr.inspect();

    expect(inspectStr.includes("QRCodeCore"), "inspect should include class name").toBeTruthy();
    expect(inspectStr.includes("@version=4"), "inspect should include version").toBeTruthy();
    expect(
      inspectStr.includes("@module_count=33"),
      "inspect should include module_count (4*4+17=33)",
    ).toBeTruthy();
  });

  it("position patterns are present", () => {
    const qr = new QRCode("test", { size: 5 });

    expect(qr.isChecked(0, 0), "Top-left corner finder pattern should be dark").toBeTruthy();
    expect(qr.isChecked(6, 0), "Top-left corner finder pattern edge should be dark").toBeTruthy();
    expect(qr.isChecked(0, 6), "Top-left corner finder pattern edge should be dark").toBeTruthy();

    const offset = qr.moduleCount - 7;
    expect(qr.isChecked(0, offset), "Top-right corner finder pattern should be dark").toBeTruthy();

    expect(
      qr.isChecked(offset, 0),
      "Bottom-left corner finder pattern should be dark",
    ).toBeTruthy();
  });

  it("timing patterns are present", () => {
    const qr = new QRCode("test", { size: 5 });

    for (let col = 8; col < qr.moduleCount - 8; col++) {
      const expected = col % 2 === 0;
      expect(
        qr.isChecked(6, col),
        `Timing pattern at row 6, col ${col} should be ${expected}`,
      ).toEqual(expected);
    }

    for (let row = 8; row < qr.moduleCount - 8; row++) {
      const expected = row % 2 === 0;
      expect(
        qr.isChecked(row, 6),
        `Timing pattern at row ${row}, col 6 should be ${expected}`,
      ).toEqual(expected);
    }
  });

  it("mode attribute returns correct symbol", () => {
    const numericQr = new QRCode("12345");
    expect(numericQr.mode(), "Numeric data should use mode_number").toEqual("modeNumber");

    const alphaQr = new QRCode("ABC123");
    expect(alphaQr.mode(), "Alphanumeric data should use mode_alpha_numk").toEqual("modeAlphaNumk");

    const byteQr = new QRCode("hello world");
    expect(byteQr.mode(), "Mixed case data should use mode_8bit_byte").toEqual("mode8bitByte");
  });

  it("multi segment mode detection", () => {
    const multiQr = new QRCode([
      { data: "123", mode: "number" },
      { data: "ABC", mode: "alphanumeric" },
    ]);

    expect(
      multiQr.isMultiSegment(),
      "Multi-segment QR should return true for multi_segment?",
    ).toBeTruthy();

    const singleQr = new QRCode("test");
    expect(
      singleQr.isMultiSegment(),
      "Single-segment QR should return false for multi_segment?",
    ).toBeFalsy();
  });

  it("qr code with whitespace", () => {
    const qrWithSpaces = new QRCode("hello world with spaces");
    const qrWithNewlines = new QRCode("line1\nline2\nline3");
    const qrWithTabs = new QRCode("tab\tseparated\tvalues");

    expect(qrWithSpaces.modules.length > 0).toBeTruthy();
    expect(qrWithNewlines.modules.length > 0).toBeTruthy();
    expect(qrWithTabs.modules.length > 0).toBeTruthy();
  });

  it("qr code with special characters", () => {
    const specialChars = "!@#$%^&*()_+-=[]{}|;:',.<>?/~`";
    const qr = new QRCode(specialChars);

    expect(qr.modules.length > 0, "Should handle special characters").toBeTruthy();
    expect(qr.moduleCount > 0, "Should have valid module count").toBeTruthy();
    expect(qr.mode(), "Special characters should use byte mode").toEqual("mode8bitByte");
  });

  it("version increases with data length", () => {
    const shortData = "x".repeat(10);
    const mediumData = "x".repeat(100);
    const longData = "x".repeat(500);

    const qrShort = new QRCode(shortData, { level: "h" });
    const qrMedium = new QRCode(mediumData, { level: "h" });
    const qrLong = new QRCode(longData, { level: "h" });

    expect(
      qrShort.version < qrMedium.version,
      "Medium data should require larger version than short",
    ).toBeTruthy();
    expect(
      qrMedium.version < qrLong.version,
      "Long data should require larger version than medium",
    ).toBeTruthy();
  });

  it("higher error correction requires larger version", () => {
    const data = "x".repeat(50);

    const qrL = new QRCode(data, { level: "l" });
    const qrH = new QRCode(data, { level: "h" });

    expect(
      qrL.version <= qrH.version,
      "Higher error correction should require same or larger version",
    ).toBeTruthy();
  });
});
