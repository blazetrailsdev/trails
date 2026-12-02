import { GearedPagination as GearedPaginationSeat } from "./namespaces.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbInspect } from "@blazetrails/ruby-compat/object";

type Direction = "asc" | "desc";

export class Order {
  static readonly INVALID_DIRECTION =
    "Invalid direction for order on %p: expected :asc or :desc, got %p";

  readonly attribute: string;
  readonly direction: Direction;

  static wrapMany(objects: unknown): Order[] {
    const array = objects == null ? [] : Array.isArray(objects) ? objects : [objects];
    return array.flatMap((object) => Order.wrap(object));
  }

  static wrap(object: unknown): Order | Order[] {
    if (typeof object === "string") {
      return new this({ attribute: object });
    } else if (object instanceof this) {
      return object;
    } else if (object != null && typeof object === "object" && !Array.isArray(object)) {
      return Object.entries(object).map(
        ([key, value]) => new this({ attribute: key, direction: value as Direction }),
      );
    } else {
      throw new ArgumentError(
        `Invalid orders: expected Symbol, Hash, or GearedPagination::Order, got ${rbInspect(object)}`,
      );
    }
  }

  constructor({ attribute, direction = "asc" }: { attribute: string; direction?: Direction }) {
    this.attribute = String(attribute);
    if (direction !== "asc" && direction !== "desc") {
      throw new ArgumentError(
        Order.INVALID_DIRECTION.replace("%p", `:${attribute}`).replace(
          "%p",
          direction == null ? "nil" : `:${String(direction)}`,
        ),
      );
    }
    this.direction = direction;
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
