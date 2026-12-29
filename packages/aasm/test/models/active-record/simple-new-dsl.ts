import { include } from "@blazetrails/ruby-compat/include";
import { AASM } from "../../../lib/aasm.js";
import { Record } from "../../support/record.js";

export class SimpleNewDsl extends Record {
  static {
    include(this, AASM);
  }
  static {
    this.aasm({ column: "status" });
  }
  static {
    this.aasm((aasm) => {
      aasm.state("unknown_scope", "another_unknown_scope");
      aasm.state("new");
    });
  }
}

export class MultipleSimpleNewDsl extends Record {
  static {
    include(this, AASM);
  }
  static {
    this.aasm("left", { column: "status" });
  }
  static {
    this.aasm("left", (aasm) => {
      aasm.state("unknown_scope", "another_unknown_scope");
      aasm.state("new");
    });
  }
}

export class AbstractClassDsl extends Record {
  static {
    include(this, AASM);
  }

  static {
    this.abstractClass = true;
  }

  static {
    this.aasm({ column: "status" });
  }
  static {
    this.aasm((aasm) => {
      aasm.state("unknown_scope", "another_unknown_scope");
      aasm.state("new");
    });
  }
}

export class ImplementedAbstractClassDsl extends AbstractClassDsl {}
