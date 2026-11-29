import type {} from "@blazetrails/vitest-matchers";
import { describe, expect, it } from "vitest";
import { QRUtil } from "../../lib/rqrcode-core.js";

const fill = (n: number, v: boolean) =>
  Array.from({ length: n }, () => new Array<boolean>(n).fill(v));

describe("RQRCodeCore::QRUtilTest", () => {
  it("demerit points 4 dark ratio", () => {
    let modules = fill(4, false);
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(100);

    modules = fill(4, true);
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(100);

    modules = [
      [true, true, false, false],
      [true, true, false, false],
      [false, false, true, true],
      [false, false, true, true],
    ];
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(0);

    modules = [
      [true, false, false, false],
      [false, true, false, false],
      [false, false, true, false],
      [false, false, false, true],
    ];
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(50);

    modules = [
      [true, true, true, true],
      [true, true, true, false],
      [true, true, false, true],
      [true, false, false, true],
    ];
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(50);

    modules = [
      [true, false, false],
      [false, true, false],
      [false, false, true],
    ];
    const expected = (Math.abs(100 * (3.0 / 9) - 50) / 5) * 10;
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toBeWithinDelta(expected, 0.01);
  });

  it("demerit points 4 dark ratio edge cases", () => {
    let modules: boolean[][] = [];
    expect(Number.isNaN(QRUtil.demeritPoints4DarkRatio(modules))).toBeTruthy();

    modules = [[false]];
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(100);

    modules = [[true]];
    expect(QRUtil.demeritPoints4DarkRatio(modules)).toEqual(100);
  });

  it("demerit points 4 dark ratio formula", () => {
    const modules = [
      [true, true, true, false, false],
      [true, true, true, false, false],
      [true, true, true, false, true],
      [true, true, false, false, false],
      [true, false, false, false, false],
    ];

    const darkCount = modules.flat().filter((m) => m === true).length;
    expect(darkCount).toEqual(13);

    const ratio = darkCount / (5 * 5);
    expect(ratio).toBeWithinDelta(0.52, 0.001);

    const ratioDelta = Math.abs(100 * ratio - 50) / 5;
    expect(ratioDelta).toBeWithinDelta(0.4, 0.001);

    const demeritPoints = ratioDelta * 10;
    expect(demeritPoints).toBeWithinDelta(4, 0.001);

    expect(QRUtil.demeritPoints4DarkRatio(modules)).toBeWithinDelta(4, 0.001);
  });
});
