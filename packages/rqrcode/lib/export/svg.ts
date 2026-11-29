import { include } from "@blazetrails/activesupport";
import type { QRCode as CoreQRCode } from "@blazetrails/rqrcode-core";
import { QRCode } from "../qrcode/qrcode.js";

type Edge = [number, number, number];

export interface BuildOptions {
  color?: string;
  offsetX?: number | null;
  offsetY?: number | null;
}

export interface SvgOptions {
  fill?: string | null;
  usePath?: boolean | null;
  offset?: number | null;
  offsetX?: number | null;
  offsetY?: number | null;
  color?: string | null;
  shapeRendering?: string | null;
  moduleSize?: number | null;
  standalone?: boolean | null;
  viewbox?: boolean | null;
  svgAttributes?: Record<string, unknown> | null;
}

export class BaseOutputSVG {
  readonly result: string[];
  protected _qrcode: CoreQRCode;

  constructor(qrcode: CoreQRCode) {
    this._qrcode = qrcode;
    this.result = [];
  }
}

export class Path extends BaseOutputSVG {
  static readonly DIR_UP = 0;
  static readonly DIR_DOWN = 1;
  static readonly DIR_LEFT = 2;
  static readonly DIR_RIGHT = 3;

  static readonly DIR_DELTAS: readonly (readonly [number, number])[] = Object.freeze([
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]);

  static readonly DIR_PATH_COMMANDS: readonly string[] = Object.freeze(["v-", "v", "h-", "h"]);

  build(moduleSize: number, options: BuildOptions = {}): void {
    const color = options.color;
    const offsetX = Math.trunc(options.offsetX ?? 0);
    const offsetY = Math.trunc(options.offsetY ?? 0);

    const modulesArray = this._qrcode.modules;
    const moduleCount = modulesArray.length;
    const matrixSize = moduleCount + 1;

    const edgeMatrix: (Edge[] | null)[][] = Array.from({ length: matrixSize }, () =>
      new Array<Edge[] | null>(matrixSize).fill(null),
    );
    let edgeCount = 0;

    for (let rowIndex = 0; rowIndex < moduleCount + 1; rowIndex++) {
      for (let colIndex = 0; colIndex < moduleCount; colIndex++) {
        const above = rowIndex > 0 && modulesArray[rowIndex - 1][colIndex];
        const below = rowIndex < moduleCount && modulesArray[rowIndex][colIndex];

        if (above && !below) {
          const x = colIndex + 1;
          const y = rowIndex;
          (edgeMatrix[y][x] ??= []).push([x, y, Path.DIR_LEFT]);
          edgeCount += 1;
        } else if (!above && below) {
          const x = colIndex;
          const y = rowIndex;
          (edgeMatrix[y][x] ??= []).push([x, y, Path.DIR_RIGHT]);
          edgeCount += 1;
        }
      }
    }

    for (let rowIndex = 0; rowIndex < moduleCount; rowIndex++) {
      for (let colIndex = 0; colIndex < moduleCount + 1; colIndex++) {
        const left = colIndex > 0 && modulesArray[rowIndex][colIndex - 1];
        const right = colIndex < moduleCount && modulesArray[rowIndex][colIndex];

        if (left && !right) {
          const x = colIndex;
          const y = rowIndex;
          (edgeMatrix[y][x] ??= []).push([x, y, Path.DIR_DOWN]);
          edgeCount += 1;
        } else if (!left && right) {
          const x = colIndex;
          const y = rowIndex + 1;
          (edgeMatrix[y][x] ??= []).push([x, y, Path.DIR_UP]);
          edgeCount += 1;
        }
      }
    }

    const pathParts: string[] = [];

    let searchY = 0;
    let searchX = 0;

    while (edgeCount > 0) {
      let startEdge: Edge | null = null;
      let foundY = searchY;
      let foundX = searchX;

      for (let y = searchY; y < matrixSize; y++) {
        const startCol = y === searchY ? searchX : 0;
        for (let x = startCol; x < matrixSize; x++) {
          const cell = edgeMatrix[y][x];
          if (!(cell && cell.length > 0)) continue;

          startEdge = cell[0];
          foundY = y;
          foundX = x;
          break;
        }
        if (startEdge) break;
      }

      searchY = foundY;
      searchX = foundX;

      let pathStr = "M" + String(startEdge![0]) + " " + String(startEdge![1]);

      let currentEdge: Edge | null | undefined = startEdge;
      let currentDir: number | null = null;
      let currentCount = 0;

      while (currentEdge) {
        const [ex, ey, edir]: Edge = currentEdge;

        const cell = edgeMatrix[ey][ex]!;
        const at = cell.indexOf(currentEdge);
        if (at !== -1) cell.splice(at, 1);
        if (cell.length === 0) edgeMatrix[ey][ex] = null;
        edgeCount -= 1;

        if (edir === currentDir) {
          currentCount += 1;
        } else {
          if (currentDir != null)
            pathStr += Path.DIR_PATH_COMMANDS[currentDir] + String(currentCount);
          currentDir = edir;
          currentCount = 1;
        }

        const delta: readonly [number, number] = Path.DIR_DELTAS[edir];
        const nextX: number = ex + delta[0];
        const nextY: number = ey + delta[1];
        const nextCell: Edge[] | null | undefined = edgeMatrix[nextY]?.[nextX];
        currentEdge = nextCell?.[0];
      }

      pathStr += "z";
      pathParts.push(pathStr);
    }

    this.result.push(
      `<path d="${pathParts.join("")}" fill="${color}" transform="translate(${offsetX},${offsetY}) scale(${moduleSize})"/>`,
    );
  }
}

export class Rect extends BaseOutputSVG {
  build(moduleSize: number, options: BuildOptions = {}): void {
    const color = options.color;
    const offsetX = Math.trunc(options.offsetX ?? 0);
    const offsetY = Math.trunc(options.offsetY ?? 0);

    this._qrcode.modules.forEach((_, c) => {
      this._qrcode.modules.forEach((_, r) => {
        if (!this._qrcode.isChecked(c, r)) return;

        const x = r * moduleSize + offsetX;
        const y = c * moduleSize + offsetY;
        this.result.push(
          `<rect width="${moduleSize}" height="${moduleSize}" x="${x}" y="${y}" fill="${color}"/>`,
        );
      });
    });
  }
}

export const SVG = {
  BaseOutputSVG,
  Path,
  Rect,

  DEFAULT_SVG_ATTRIBUTES: [
    `version="1.1"`,
    `xmlns="http://www.w3.org/2000/svg"`,
    `xmlns:xlink="http://www.w3.org/1999/xlink"`,
    `xmlns:ev="http://www.w3.org/2001/xml-events"`,
  ],

  SVG_PATH_COMMANDS: {
    move: "M",
    up: "v-",
    down: "v",
    left: "h-",
    right: "h",
    close: "z",
  },

  /** @missingRailsArgs join — PERMANENT */
  asSvg(this: QRCode, options: SvgOptions = {}): string {
    let fill = options.fill;
    const usePath = options.usePath;
    const offset = Math.trunc(options.offset ?? 0);
    const offsetX = "offsetX" in options ? Math.trunc(options.offsetX ?? 0) : offset;
    const offsetY = "offsetY" in options ? Math.trunc(options.offsetY ?? 0) : offset;
    let color = options.color ?? "000";
    const shapeRendering = options.shapeRendering ?? "crispEdges";
    const moduleSize = options.moduleSize ?? 11;
    const standalone = options.standalone == null || options.standalone;
    const viewbox = options.viewbox == null ? false : options.viewbox;
    const svgAttributes = options.svgAttributes ?? {};

    const width = this.qrcode.moduleCount * moduleSize + 2 * offsetX;
    const height = this.qrcode.moduleCount * moduleSize + 2 * offsetY;
    const dimension = Math.max(width, height);
    const dimensionsAttr = viewbox
      ? `viewBox="0 0 ${width} ${height}"`
      : `width="${width}" height="${height}"`;

    const svgTagAttributes = [
      ...SVG.DEFAULT_SVG_ATTRIBUTES,
      dimensionsAttr,
      `shape-rendering="${shapeRendering}"`,
      ...Object.entries(svgAttributes).map(([k, v]) => `${k}="${v}"`),
    ].join(" ");

    const xmlTag = `<?xml version="1.0" standalone="yes"?>`;
    const openTag = `<svg ${svgTagAttributes}>`;
    const closeTag = "</svg>";

    color = color.startsWith(":") ? color.slice(1) : `#${color}`;

    const outputTag = new (usePath ? Path : Rect)(this.qrcode);
    outputTag.build(moduleSize, { offsetX, offsetY, color });

    if (fill) {
      fill = fill.startsWith(":") ? fill.slice(1) : `#${fill}`;
      outputTag.result.unshift(
        `<rect width="${dimension}" height="${dimension}" x="0" y="0" fill="${fill}"/>`,
      );
    }

    if (standalone) {
      outputTag.result.unshift(xmlTag, openTag);
      outputTag.result.push(closeTag);
    }

    return outputTag.result.join("");
  },
};

include(QRCode, SVG);
