import { ArgumentError } from "./argument-error.js";
import { Digest } from "./digest.js";
import { Encoding } from "./encoding.js";
import { Errno } from "./errno.js";
import { Fiber } from "./fiber.js";
import { File } from "./file.js";
import { Hash, hashDelete } from "./hash.js";
import { constSet, rbClassNewInstance } from "./include.js";
import { kernelCatch, kernelThrow } from "./kernel-catch.js";
import { format } from "./kernel-format.js";
import { kernelRand } from "./kernel-rand.js";
import { Marshal } from "./marshal.js";
import { Mutex } from "./mutex.js";
import { TopLevel } from "./object.js";
import { Process } from "./process.js";
import { rbEqual } from "./rb-equal.js";
import { RUBY_PLATFORM } from "./ruby-platform.js";
import { StandardError } from "./standard-error.js";
import { isSymbol, symbolToS } from "./symbol.js";
import { ThreadError } from "./thread-error.js";

type Table = Hash<unknown, unknown>;

const encoding = Encoding.ASCII_8BIT;
const RDWR_ACCESS = { mode: File.RDWR | File.CREAT, binmode: true, encoding };
const RD_ACCESS = { mode: File.RDONLY, binmode: true, encoding };
const WR_ACCESS = { mode: File.WRONLY | File.CREAT | File.TRUNC, binmode: true, encoding };

const CHECKSUM_ALGO = Digest.SHA512;
const ON_WINDOWS = () => /mswin|mingw|bccwin|wince/.test(RUBY_PLATFORM());
const EMPTY_MARSHAL_DATA = Marshal.dump(new Hash());
const EMPTY_MARSHAL_CHECKSUM = CHECKSUM_ALGO.digest(EMPTY_MARSHAL_DATA);

/**
 * Ruby's stdlib `PStore` (`vendor/ruby/v3.3.11/lib/pstore.rb:328`): a Hash
 * persisted in one file through `Marshal`, read and written inside a
 * transaction. A Symbol key is spelled with its colon (`":foo"`), as `Marshal`
 * reads one.
 *
 * @noRailsEquivalent PERMANENT
 */
export class PStore {
  /** @noRailsEquivalent PERMANENT */
  static readonly VERSION = "0.2.1";
  /** @noRailsEquivalent PERMANENT */
  declare static Error: typeof PStoreError;

  /** @noRailsEquivalent PERMANENT — `PStore#ultra_safe` (`vendor/ruby/v3.3.11/lib/pstore.rb:358`). */
  ultraSafe = false;

  readonly #filename: string;
  #abort = false;
  readonly #threadSafe: boolean;
  readonly #lock = new Mutex();
  #rdonly = false;
  #table: Table = new Hash();

  protected constructor(file: string, threadSafe = false) {
    this.#filename = file;
    this.#threadSafe = threadSafe;
  }

  /** @noRailsEquivalent PERMANENT — `PStore#initialize` (`vendor/ruby/v3.3.11/lib/pstore.rb:375`). */
  static async new<T extends PStore>(
    this: { prototype: T },
    file: string,
    threadSafe = false,
  ): Promise<T> {
    const dir = File.dirname(file);
    if (!(await File.isDirectoryAsync(dir))) {
      throw new PStoreError(format("directory %s does not exist", dir));
    }
    if ((await File.isExistAsync(file)) && !(await File.isReadableAsync(file))) {
      throw new PStoreError(format("file %s not readable", file));
    }
    return rbClassNewInstance(this, file, threadSafe);
  }

  #inTransaction(): void {
    if (!this.#lock.isLocked()) throw new PStoreError("not in transaction");
  }

  #inTransactionWr(): void {
    this.#inTransaction();
    if (this.#rdonly) throw new PStoreError("in read-only transaction");
  }

  /** @noRailsEquivalent PERMANENT — `PStore#[]` (`vendor/ruby/v3.3.11/lib/pstore.rb:420`). */
  get(key: unknown): unknown {
    this.#inTransaction();
    return this.#table.get(key) ?? null;
  }

  /** @noRailsEquivalent PERMANENT — `PStore#fetch` (`vendor/ruby/v3.3.11/lib/pstore.rb:439`). */
  fetch(key: unknown, defaultValue: unknown = PStoreError): unknown {
    this.#inTransaction();
    if (!this.#table.isKey(key)) {
      if (defaultValue === PStoreError) {
        throw new PStoreError(format("undefined key '%s'", isSymbol(key) ? symbolToS(key) : key));
      } else {
        return defaultValue;
      }
    }
    return this.#table.get(key);
  }

  /** @noRailsEquivalent PERMANENT — `PStore#[]=` (`vendor/ruby/v3.3.11/lib/pstore.rb:462`). */
  set(key: unknown, value: unknown): void {
    this.#inTransactionWr();
    this.#table.set(key, value);
  }

  /** @noRailsEquivalent PERMANENT — `PStore#delete` (`vendor/ruby/v3.3.11/lib/pstore.rb:479`). */
  delete(key: unknown): unknown {
    this.#inTransactionWr();
    return hashDelete(this.#table, key);
  }

  /** @noRailsEquivalent PERMANENT — `PStore#keys` (`vendor/ruby/v3.3.11/lib/pstore.rb:493`). */
  keys(): unknown[] {
    this.#inTransaction();
    return [...this.#table.keys()];
  }

  /** @noRailsEquivalent PERMANENT — `PStore#roots` (`vendor/ruby/v3.3.11/lib/pstore.rb:497`). */
  roots(): unknown[] {
    return this.keys();
  }

  /** @noRailsEquivalent PERMANENT — `PStore#key?` (`vendor/ruby/v3.3.11/lib/pstore.rb:508`). */
  isKey(key: unknown): boolean {
    this.#inTransaction();
    return this.#table.isKey(key);
  }

  /** @noRailsEquivalent PERMANENT — `PStore#root?` (`vendor/ruby/v3.3.11/lib/pstore.rb:512`). */
  isRoot(key: unknown): boolean {
    return this.isKey(key);
  }

  /** @noRailsEquivalent PERMANENT — `PStore#path` (`vendor/ruby/v3.3.11/lib/pstore.rb:518`). */
  path(): string {
    return this.#filename;
  }

  /** @noRailsEquivalent PERMANENT — `PStore#commit` (`vendor/ruby/v3.3.11/lib/pstore.rb:527`). */
  commit(): never {
    this.#inTransaction();
    this.#abort = false;
    kernelThrow(":pstore_abort_transaction");
  }

  /** @noRailsEquivalent PERMANENT — `PStore#abort` (`vendor/ruby/v3.3.11/lib/pstore.rb:538`). */
  abort(): never {
    this.#inTransaction();
    this.#abort = true;
    kernelThrow(":pstore_abort_transaction");
  }

  /**
   * `PStore#transaction` (`vendor/ruby/v3.3.11/lib/pstore.rb:554`). `Mutex#lock`
   * waits where Ruby's raises for the fiber already holding it, so the
   * thread-safe arm goes through `Mutex#synchronize`, which raises.
   *
   * @noRailsEquivalent PERMANENT
   */
  async transaction<T>(block: (pstore: this) => T | Promise<T>): Promise<T | null>;
  /** @noRailsEquivalent PERMANENT */
  async transaction<T>(
    readOnly: boolean,
    block: (pstore: this) => T | Promise<T>,
  ): Promise<T | null>;
  async transaction<T>(
    readOnly: boolean | ((pstore: this) => T | Promise<T>),
    block?: (pstore: this) => T | Promise<T>,
  ): Promise<T | null> {
    if (typeof readOnly === "function") {
      block = readOnly;
      readOnly = false;
    }
    const rdonly = readOnly;
    let value: T | null = null;
    const locked = async (): Promise<void> => {
      this.#rdonly = rdonly;
      this.#abort = false;
      const file = await this.#openAndLockFile(this.#filename, rdonly);
      if (file) {
        try {
          const [table, checksum, originalDataSize] = await this.#loadData(file, rdonly);
          this.#table = table;

          await kernelCatch(":pstore_abort_transaction", async () => {
            value = await block!(this);
          });

          if (!this.#abort && !rdonly) await this.#saveData(checksum!, originalDataSize!, file);
        } finally {
          file.close();
        }
      } else {
        this.#table = new Hash();
        await kernelCatch(":pstore_abort_transaction", async () => {
          value = await block!(this);
        });
      }
    };

    if (!this.#threadSafe) {
      const fiber = Fiber.current();
      if (!this.#lock.tryLock()) throw new PStoreError("nested transaction");
      try {
        await locked();
      } finally {
        this.#lock.unlock(fiber);
      }
    } else {
      let synchronized: Promise<void>;
      try {
        synchronized = this.#lock.synchronize(locked);
      } catch (error) {
        if (!(error instanceof ThreadError)) throw error;
        throw new PStoreError("nested transaction");
      }
      await synchronized;
    }
    return value;
  }

  async #openAndLockFile(filename: string, readOnly: boolean): Promise<File | null> {
    if (readOnly) {
      try {
        const file = await File.openAsync(filename, RD_ACCESS);
        try {
          await file.flockAsync(File.LOCK_SH);
          return file;
        } catch (error) {
          file.close();
          throw error;
        }
      } catch (error) {
        if (!(error instanceof Errno.ENOENT)) throw error;
        return null;
      }
    } else {
      const file = await File.openAsync(filename, RDWR_ACCESS);
      await file.flockAsync(File.LOCK_EX);
      return file;
    }
  }

  /**
   * `load_data` (`vendor/ruby/v3.3.11/lib/pstore.rb:648`). `Marshal.load` reads
   * bytes and not an IO, so the `EOFError` of `:654` is its "too short" error.
   */
  async #loadData(
    file: File,
    readOnly: boolean,
  ): Promise<[table: Table, checksum?: Uint8Array, size?: number]> {
    const data = (await file.readAsync()) as Uint8Array;
    if (readOnly) {
      let table: unknown;
      try {
        table = this.load(data);
        if (!(table instanceof Hash)) throw new PStoreError("PStore file seems to be corrupted.");
      } catch (error) {
        const eof = error instanceof ArgumentError && error.message === "marshal data too short";
        if (!eof) throw error;
        table = new Hash();
      }
      return [table as Table];
    } else {
      let table: unknown;
      let checksum: Uint8Array;
      let size: number;
      if (data.length === 0) {
        table = new Hash();
        checksum = this.emptyMarshalChecksum();
        size = this.emptyMarshalData().length;
      } else {
        table = this.load(data);
        checksum = CHECKSUM_ALGO.digest(data);
        size = data.length;
        if (!(table instanceof Hash)) throw new PStoreError("PStore file seems to be corrupted.");
      }
      return [table as Table, checksum, size];
    }
  }

  async #saveData(
    originalChecksum: Uint8Array,
    originalFileSize: number,
    file: File,
  ): Promise<void> {
    const newData = this.dump(this.#table);

    if (
      newData.length !== originalFileSize ||
      !rbEqual(CHECKSUM_ALGO.digest(newData), originalChecksum)
    ) {
      if (this.ultraSafe && !ON_WINDOWS()) {
        await this.#saveDataWithAtomicFileRenameStrategy(newData, file);
      } else {
        await this.#saveDataWithFastStrategy(newData, file);
      }
    }
  }

  async #saveDataWithAtomicFileRenameStrategy(data: Uint8Array, _file: File): Promise<void> {
    const tempFilename = `${this.#filename}.tmp.${Process.pid}.${kernelRand(1000000)}`;
    const tempFile = await File.openAsync(tempFilename, WR_ACCESS);
    try {
      await tempFile.flockAsync(File.LOCK_EX);
      await tempFile.writeAsync(data);
      tempFile.flush();
      await File.renameAsync(tempFilename, this.#filename);
    } catch (error) {
      await File.deleteAsync(tempFilename).catch(() => null);
      throw error;
    } finally {
      tempFile.close();
    }
  }

  async #saveDataWithFastStrategy(data: Uint8Array, file: File): Promise<void> {
    file.rewind();
    await file.writeAsync(data);
    await file.truncateAsync(data.length);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/pstore.rb:720`. */
  dump(table: Table): Uint8Array {
    return Marshal.dump(table);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/pstore.rb:726`. */
  load(content: Uint8Array): unknown {
    return Marshal.load(content);
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/pstore.rb:730`. */
  emptyMarshalData(): Uint8Array {
    return EMPTY_MARSHAL_DATA;
  }

  /** @noRailsEquivalent PERMANENT — `vendor/ruby/v3.3.11/lib/pstore.rb:733`. */
  emptyMarshalChecksum(): Uint8Array {
    return EMPTY_MARSHAL_CHECKSUM;
  }
}

/** `PStore::Error` (`vendor/ruby/v3.3.11/lib/pstore.rb:339`). */
class PStoreError extends StandardError {}

constSet(TopLevel, "PStore", PStore);
constSet(PStore, "Error", PStoreError);
