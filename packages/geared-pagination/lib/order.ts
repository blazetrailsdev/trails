import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { presenceIn, wrap as arrayWrap } from "@blazetrails/activesupport";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import { isPlainHash, rbInspect } from "@blazetrails/ruby-compat/object";

type Direction = "asc" | "desc";

export class Order {
  static readonly INVALID_DIRECTION =
    "Invalid direction for order on %p: expected :asc or :desc, got %p";

  readonly attribute: string;
  readonly direction: Direction;

  static wrapMany(objects: unknown): Order[] {
    return arrayWrap(objects).flatMap((object) => this.wrap(object));
  }

  static wrap(object: unknown): Order | Order[] {
    if (typeof object === "string") {
      return new this({ attribute: object });
    } else if (isPlainHash(object)) {
      return Object.entries(object).map(
        ([key, value]) => new this({ attribute: key, direction: value as Direction }),
      );
    } else if (object instanceof this) {
      return object;
    } else {
      throw new ArgumentError(
        `Invalid orders: expected Symbol, Hash, or GearedPagination::Order, got ${rbInspect(object)}`,
      );
    }
  }

  constructor({ attribute, direction = "asc" }: { attribute: string; direction?: Direction }) {
    this.attribute = String(attribute);
    const presence = presenceIn<Direction>(direction, ["asc", "desc"]);
    if (presence == null) {
      throw new ArgumentError(
        format(
          Order.INVALID_DIRECTION,
          `:${attribute}`,
          direction == null ? null : `:${String(direction)}`,
        ),
      );
    }
    this.direction = presence;
  }

  isAsc(): boolean {
    return this.direction === "asc";
  }

  isDesc(): boolean {
    return !this.isAsc();
  }

  equals(other: unknown): boolean {
    return (
      other instanceof Order &&
      this.attribute === other.attribute &&
      this.direction === other.direction
    );
  }
}

GearedPaginationSeat.Order = Order;
