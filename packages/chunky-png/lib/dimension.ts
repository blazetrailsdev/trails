import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { rbHash } from "@blazetrails/ruby-compat/rb-hash";
import { Point } from "./point.js";

/** @internal */
function buildDimensionFromObject(source: unknown): Dimension {
  let m: RegExpExecArray | null;
  if (source instanceof Dimension) {
    return source;
  } else if (source instanceof Point) {
    return new Dimension(source.x, source.y);
  } else if (Array.isArray(source)) {
    return new Dimension(source[0], source[1]);
  } else if (isPlainObject(source)) {
    const width = source.width;
    const height = source.height;
    return new Dimension(width, height);
  } else if (typeof source === "string" && (m = Dimension.DIMENSION_REGEXP.exec(source))) {
    return new Dimension(m[1], m[2]);
  } else {
    if (rbObjRespondTo(source, "width") && rbObjRespondTo(source, "height")) {
      const { width, height } = source as { width: unknown; height: unknown };
      return new Dimension(width, height);
    } else {
      throw new ArgumentError(`Don't know how to construct a dimension from ${rbInspect(source)}!`);
    }
  }
}

class Dimension {
  static readonly DIMENSION_REGEXP = /^[([{]?(\d+)\s*[x,]?\s*(\d+)[)\]}]?$/m;

  width: number;

  height: number;

  constructor(width: unknown, height: unknown) {
    [this.width, this.height] = [toI(width) as number, toI(height) as number];
  }

  area(): number {
    return this.width * this.height;
  }

  isInclude(...pointLike: unknown[]): boolean {
    const point = Point(...pointLike);
    return point.x >= 0 && point.x < this.width && point.y >= 0 && point.y < this.height;
  }

  eql(other: unknown): boolean {
    if (
      isPlainObject(other) ||
      !(rbObjRespondTo(other, "width") && rbObjRespondTo(other, "height"))
    ) {
      return false;
    }
    const { width, height } = other as { width: unknown; height: unknown };
    return width === this.width && height === this.height;
  }

  hash(): number {
    return rbHash([this.width, this.height]);
  }

  cmp(other: { area(): number }): number | null {
    return cmp(other.area(), this.area());
  }

  toA(): [number, number] {
    return [this.width, this.height];
  }

  toAry(): [number, number] {
    return this.toA();
  }
}

const DimensionFactory = new Proxy(Dimension, {
  apply(_target, _thisArg, args: unknown[]): Dimension {
    switch (args.length) {
      case 2:
        return new Dimension(...(args as [unknown, unknown]));
      case 1:
        return buildDimensionFromObject(args[0]);
      default:
        throw new ArgumentError(`Don't know how to construct a dimension from ${rbInspect(args)}`);
    }
  },
}) as typeof Dimension & ((...args: unknown[]) => Dimension);

Dimension.prototype.constructor = DimensionFactory;

type DimensionFactory = Dimension;

export { DimensionFactory as Dimension };
