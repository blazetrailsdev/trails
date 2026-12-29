import {
  Concern,
  classAttribute,
  extend,
  mattrAccessor,
  presence,
} from "@blazetrails/activesupport";
import { aryJoin } from "@blazetrails/ruby-compat/array";
import { classModule } from "@blazetrails/ruby-compat/include";
import { rbObjClass, rbObjIsProc } from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ActiveJob } from "./namespaces.js";

interface QueueNameClass {
  defaultQueueName: unknown;
  queueName: unknown;
  queueNameDelimiter: string;
  queueNamePrefix: unknown;
  queueNameFromPart(partName: unknown): string;
}

interface QueueNameJob {
  /** @internal */
  _queueName: unknown;
}

export class ClassMethods {
  declare static defaultQueueName: unknown;

  static queueAs(
    this: QueueNameClass,
    partName: unknown = null,
    block?: (this: QueueNameJob) => unknown,
  ): void {
    if (block !== undefined) {
      this.queueName = block;
    } else {
      this.queueName = this.queueNameFromPart(partName);
    }
  }

  /** @internal */
  static queueNameFromPart(this: QueueNameClass, partName: unknown): string {
    const queueName = partName != null && partName !== false ? partName : this.defaultQueueName;
    const nameParts = [presence(this.queueNamePrefix), queueName];
    return aryJoin(
      nameParts
        .filter((x) => x != null)
        .map((namePart) => (isSymbol(namePart) ? symbolToS(namePart) : namePart)),
      this.queueNameDelimiter,
    );
  }
}
mattrAccessor.call(ClassMethods, "defaultQueueName", { default: "default" });

export class QueueName {
  static readonly [classModule] = true;
  declare static ClassMethods: typeof ClassMethods;
  /** @internal */
  declare _queueName: unknown;
  declare queueNamePrefix: unknown;
  declare isQueueNamePrefix: () => boolean;

  /** @missingRailsName instanceExec — PERMANENT */
  get queueName(): unknown {
    if (rbObjIsProc(this._queueName)) {
      this._queueName = (rbObjClass(this) as unknown as QueueNameClass).queueNameFromPart(
        this._queueName.call(this),
      );
    }
    return this._queueName;
  }
}
extend(QueueName, Concern);
Object.defineProperty(QueueName, "ClassMethods", { value: ClassMethods });
(
  QueueName as unknown as { included(base: null, block: (this: QueueNameClass) => void): void }
).included(null, function (this: QueueNameClass) {
  classAttribute.call(this, "queueName", {
    instanceAccessor: false,
    default: function (this: QueueNameJob) {
      return (rbObjClass(this) as unknown as QueueNameClass).defaultQueueName;
    },
  });
  classAttribute.call(this, "queueNameDelimiter", { instanceAccessor: false, default: "_" });
  classAttribute.call(this, "queueNamePrefix");
});

ActiveJob.QueueName = QueueName;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => QueueName, null, "ActiveJob::QueueName"],
  [() => ClassMethods, null, "ActiveJob::QueueName::ClassMethods"],
]);
