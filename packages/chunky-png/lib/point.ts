import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { cmp } from "@blazetrails/ruby-compat/comparable";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Dimension } from "./dimension.js";

/** @internal */
function buildPointFromObject(source: unknown): Point {
  let m: RegExpExecArray | null;
  if (source instanceof Point) {
    return source;
  } else if (source instanceof Dimension) {
    return new Point(source.width, source.height);
  } else if (Array.isArray(source)) {
    return new Point(source[0], source[1]);
  } else if (isPlainObject(source)) {
    const x = source.x;
    const y = source.y;
    return new Point(x, y);
  } else if (typeof source === "string" && (m = Point.POINT_REGEXP.exec(source))) {
    return new Point(toI(m[1]), toI(m[2]));
  } else {
    if (rbObjRespondTo(source, "x") && rbObjRespondTo(source, "y")) {
      const { x, y } = source as { x: unknown; y: unknown };
      return new Point(x, y);
    } else {
      throw new ArgumentError(`Don't know how to construct a point from ${rbInspect(source)}!`);
    }
  }
}

class Point {
  static readonly POINT_REGEXP = /^[([{]?(\d+)\s*[,]?\s*(\d+)[)\]}]?$/m;

  x: number;

  y: number;

  constructor(x: unknown, y: unknown) {
    [this.x, this.y] = [toI(x) as number, toI(y) as number];
  }

  /** @inventedArm if — PERMANENT */
  eql(other: Point): boolean {
    if (isPlainObject(other)) {
      throw new NoMethodError("undefined method `x' for an instance of Hash", "x", [], false, {
        receiver: other,
      });
    }
    return other.x === this.x && other.y === this.y;
  }

  cmp(other: { x: number; y: number }): number | null {
    return cmp(this.y, other.y) === 0 ? cmp(this.x, other.x) : cmp(this.y, other.y);
  }

  toA(): [number, number] {
    return [this.x, this.y];
  }

  toAry(): [number, number] {
    return this.toA();
  }

  isWithinBounds(...dimensionLike: unknown[]): boolean {
    return Dimension(...dimensionLike).isInclude(this);
  }
}

const PointFactory = new Proxy(Point, {
  apply(_target, _thisArg, args: unknown[]): Point {
    switch (args.length) {
      case 2:
        return new Point(...(args as [unknown, unknown]));
      case 1:
        return buildPointFromObject(args[0]);
      default:
        throw new ArgumentError(`Don't know how to construct a point from ${rbInspect(args)}!`);
    }
  },
}) as typeof Point & ((...args: unknown[]) => Point);

Point.prototype.constructor = PointFactory;

type PointFactory = Point;

export { PointFactory as Point };
