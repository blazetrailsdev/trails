import { uuidV4 } from "@blazetrails/activesupport";
import { rbDeclareIvar } from "@blazetrails/ruby-compat/object";
import { Transaction as InternalTransaction } from "./connection-adapters/abstract/transaction.js";

export class Transaction {
  private _internalTransaction: InternalTransaction | null;
  private _uuid: string | null = null;

  constructor(internalTransaction: InternalTransaction | null) {
    this._internalTransaction = internalTransaction;
  }

  afterCommit(fn: () => void | Promise<void>): unknown {
    if (this._internalTransaction == null) {
      return fn();
    } else {
      return this._internalTransaction.afterCommit(fn);
    }
  }

  afterRollback(fn: () => void | Promise<void>): unknown {
    return this._internalTransaction?.afterRollback(fn) ?? null;
  }

  isOpen(): boolean {
    return !this.isClosed();
  }

  isClosed(): boolean {
    return this._internalTransaction == null || this._internalTransaction.closed;
  }

  isBlank(): boolean {
    return this.isClosed();
  }

  uuid(): string | null {
    if (this._internalTransaction != null) {
      return (this._uuid ??= uuidV4());
    }
    return null;
  }

  static readonly NULL_TRANSACTION = new Transaction(null);
}

rbDeclareIvar(Transaction, "@internal_transaction", "_internalTransaction");
