import { rbObjAsString, rbObjId } from "@blazetrails/ruby-compat/object";
import { beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../lib/flipper.js";

const describedClass = Flipper.Gate;

describe("Flipper::Gate", () => {
  describe("#inspect", () => {
    describe("for subclass", () => {
      const subclass = class extends describedClass {
        override get name() {
          return "name";
        }

        override get key() {
          return "key";
        }

        override get dataType() {
          return "set";
        }
      };

      let subject: InstanceType<typeof subclass>;

      beforeEach(() => {
        subject = new subclass();
      });

      it("includes attributes", () => {
        const string = subject.inspect();
        expect(string).toContain(rbObjAsString(rbObjId(subject)));
        expect(string).toContain("name=:name");
        expect(string).toContain("key=:key");
        expect(string).toContain("data_type=:set");
      });
    });
  });
});
