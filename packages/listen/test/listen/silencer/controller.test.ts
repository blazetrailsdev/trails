import { describe, it } from "vitest";

import type { Silencer, SilencerOptions } from "../../../lib/silencer.js";
import { Controller } from "../../../lib/silencer/controller.js";

const inspect = (o: SilencerOptions) =>
  JSON.stringify(o, (_k, v) => (v instanceof RegExp ? String(v) : v));

const instanceDouble = () => {
  const allowed: string[] = [];
  const silencer = {
    configure(options: SilencerOptions) {
      if (!allowed.includes(inspect(options))) {
        throw new Error(`received :configure with unexpected arguments ${inspect(options)}`);
      }
    },
  } as unknown as Silencer;
  const allow = (options: SilencerOptions) => {
    allowed.push(inspect(options));
  };
  return { silencer, allow };
};

describe("Listen::Silencer::Controller", () => {
  describe("append_ignores", () => {
    describe("with no previous :ignore rules", () => {
      const subject = () => {
        const { silencer, allow } = instanceDouble();
        allow({});
        return { controller: new Controller(silencer, {}), allow };
      };

      describe("when providing a nil", () => {
        it("sets the given :ignore rules as empty array", () => {
          const { controller, allow } = subject();
          allow({ ignore: [] });
          controller.appendIgnores(null);
        });
      });

      describe("when providing a single regexp as argument", () => {
        it("sets the given :ignore rules as array", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/] });
          controller.appendIgnores(/foo/);
        });
      });

      describe("when providing multiple arguments", () => {
        it("sets the given :ignore rules as a flat array", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/, /bar/] });
          controller.appendIgnores(/foo/, /bar/);
        });
      });

      describe("when providing as array", () => {
        it("sets the given :ignore rules", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/, /bar/] });
          controller.appendIgnores([/foo/, /bar/]);
        });
      });
    });

    describe("with previous :ignore rules", () => {
      const subject = () => {
        const { silencer, allow } = instanceDouble();
        allow({ ignore: [/foo/, /bar/] });
        return { controller: new Controller(silencer, { ignore: [/foo/, /bar/] }), allow };
      };

      describe("when providing a nil", () => {
        it("reconfigures with existing :ignore rules", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/, /bar/] });
          controller.appendIgnores(null);
        });
      });

      describe("when providing a single regexp as argument", () => {
        it("appends the given :ignore rules as array", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/, /bar/, /baz/] });
          controller.appendIgnores(/baz/);
        });
      });

      describe("when providing multiple arguments", () => {
        it("appends the given :ignore rules as a flat array", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/, /bar/, /baz/, /bak/] });
          controller.appendIgnores(/baz/, /bak/);
        });
      });

      describe("when providing as array", () => {
        it("appends the given :ignore rules", () => {
          const { controller, allow } = subject();
          allow({ ignore: [/foo/, /bar/, /baz/, /bak/] });
          controller.appendIgnores([/baz/, /bak/]);
        });
      });
    });
  });
});
