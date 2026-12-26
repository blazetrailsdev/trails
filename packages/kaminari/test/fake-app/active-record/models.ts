import { Base, Migration, type Relation } from "@blazetrails/activerecord";
import { DatabaseTasks } from "@blazetrails/activerecord/tasks/database-tasks.js";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- a has_many proxy over any model. */
type HasMany = any;

export class User extends Base {
  declare name: string;
  declare age: number;
  declare authorships: HasMany;
  declare readerships: HasMany;
  declare booksAuthored: HasMany;
  declare booksRead: HasMany;
  declare addresses: HasMany;
  declare static byName: () => Relation<User>;
  declare static byReadCount: () => Relation<User>;

  static {
    this.hasMany("authorships");
    this.hasMany("readerships");
    this.hasMany("booksAuthored", { through: "authorships", source: "book" });
    this.hasMany("booksRead", { through: "readerships", source: "book" });
    this.hasMany("addresses", { className: "User::Address" });

    this.scope("byName", function (this: Relation<User>) {
      return this.order("name");
    });
    this.scope("byReadCount", function (this: Relation<User>) {
      const cols =
        User.connectionDbConfig().adapter === "postgresql"
          ? User.columnNames().map((column: string) => `"users"."${column}"`)
          : ["users.id"];
      return this.group(...cols)
        .select(`count(readerships.id) AS read_count, ${cols.join(", ")}`)
        .order("read_count DESC");
    });
  }

  readers(): Relation<User> & { byReadCount(): Relation<User> } {
    return User.joins({ booksRead: "authors" }).where({ authors_books: { id: this.id } }) as never;
  }
}

export class Authorship extends Base {
  static {
    this.belongsTo("user");
    this.belongsTo("book");
  }
}

export class CurrentAuthorship extends Base {
  static {
    this.tableName = "authorships";
    this.belongsTo("user");
    this.belongsTo("book");
    this.defaultScope(function (this: Relation<Base>) {
      return this.where({ deleted_at: null });
    });
  }
}

export class Readership extends Base {
  static {
    this.belongsTo("user");
    this.belongsTo("book");
  }
}

export class Book extends Base {
  declare title: string;
  declare readers: HasMany;

  static {
    this.hasMany("authorships");
    this.hasMany("readerships");
    this.hasMany("authors", { through: "authorships", source: "user" });
    this.hasMany("readers", { through: "readerships", source: "user" });
  }
}

export class Admin extends User {}

export class Address extends Base {
  declare street: string;

  static {
    constSet(User, "Address", this);
    this.tableName = "user_addresses";
    this.belongsTo("user");
  }
}

export class Animal extends Base {
  declare name: string;
}
export class Mammal extends Animal {}
export class Dog extends Mammal {}
export class Cat extends Mammal {}
export class Insect extends Animal {}

export class Product extends Base {
  static {
    this.abstractClass = true;
  }
}
export class Device extends Product {
  declare name: string;
  declare age: number;
}

for (const [name, klass] of Object.entries({
  User,
  Authorship,
  CurrentAuthorship,
  Readership,
  Book,
  Admin,
  Animal,
  Mammal,
  Dog,
  Cat,
  Insect,
  Product,
  Device,
}))
  constSet(TopLevel, name, klass);

Migration.verbose = false;
DatabaseTasks.root = Trails.root()!.toString();
await DatabaseTasks.dropCurrent("test");
await DatabaseTasks.createCurrent("test");
await Base.establishConnection();

class CreateAllTables extends Migration.get(5.0) {
  override async up(): Promise<void> {
    await this.createTable("gem_defined_models", (t) => {
      t.string("name");
      t.integer("age");
    });
    await this.createTable("users", (t) => {
      t.string("name");
      t.integer("age");
    });
    await this.createTable("books", (t) => {
      t.string("title");
    });
    await this.createTable("readerships", (t) => {
      t.integer("user_id");
      t.integer("book_id");
    });
    await this.createTable("authorships", (t) => {
      t.integer("user_id");
      t.integer("book_id");
      t.datetime("deleted_at");
    });
    await this.createTable("user_addresses", (t) => {
      t.string("street");
      t.integer("user_id");
    });
    await this.createTable("devices", (t) => {
      t.string("name");
      t.integer("age");
    });
    await this.createTable("animals", (t) => {
      t.string("type");
      t.string("name");
    });
  }
}
await new CreateAllTables().up();

for (const klass of [
  User,
  Authorship,
  CurrentAuthorship,
  Readership,
  Book,
  Admin,
  Address,
  Animal,
  Mammal,
  Dog,
  Cat,
  Insect,
  Device,
])
  await klass.loadSchema();
