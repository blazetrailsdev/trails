import { describe, expect, it } from "vitest";
import { extractTestsFromSource } from "@blazetrails/app-parity/test-compare/extract-ts-core";

/** Index a file's extracted tests by description → assertionCount. */
function tsAssertionCounts(source: string, relPath = "packages/activerecord/test/cases/x.test.ts") {
  const info = extractTestsFromSource(source, relPath);
  const out: Record<string, number | undefined> = {};
  for (const tc of info.testCases) out[tc.description] = tc.assertionCount;
  return out;
}

describe("TS extractor assertion-count collection", () => {
  it("counts each expect(...) chain once, not per matcher call", () => {
    const src = `
      describe("s", () => {
        it("two expects", () => {
          expect(a).toEqual(1);
          expect(b).not.toBeNull();
        });
      });
    `;
    expect(tsAssertionCounts(src)["two expects"]).toBe(2);
  });

  it("counts a receiver-form x.expect(...) only as Minitest::Mock#expect, as the Ruby extractor does", () => {
    const src = `
      it("receiver expect", () => {
        const name = params.expect({ person: "name" }).expect("name");
        params.expectBang("id");
        params.expect("a", "b");
        mock.expect("call", null, [1]);
        assertEqual("David", name);
        expect(name).toBe("David");
      });
    `;
    const info = extractTestsFromSource(src, "packages/actionpack/test/x.test.ts");
    expect(info.testCases[0].assertionCount).toBe(3);
    expect(info.testCases[0].assertionKinds).toEqual(["expect", "assertEqual", "toBe"]);
  });

  it("reads toHaveLength(0) as assert_empty, and counts an opened session's assertions", () => {
    const src = `
      it("empty", () => {
        const otherDevice = t().openSession();
        expect(a).toHaveLength(0);
        expect(b).not.toHaveLength(0);
        expect(c).toHaveLength(2);
        otherDevice.assertResponse(":success");
        other.assertResponse(":success");
      });
      it("another scope", () => {
        otherDevice.assertResponse(":success");
      });
    `;
    const { testCases } = extractTestsFromSource(src, "examples/chat/test/x.test.ts");
    expect(testCases.map((tc) => tc.assertionKinds)).toEqual([
      ["toBeEmpty", "not:toBeEmpty", "toHaveLength", "assertResponse"],
      [],
    ]);
  });

  it("reads a two-argument mustBe / wontBe as assertPredicate / refutePredicate", () => {
    const src = `
      it("spec forms", () => {
        mustBe(x, "isEmpty");
        wontBe(x, "isEmpty");
        mustBe(x, "<", 3);
        mustBe(x, "isNil");
        wontBe(x, "isNil");
      });
    `;
    const info = extractTestsFromSource(src, "packages/rack-test/test/x.test.ts");
    expect(info.testCases[0].assertionKinds).toEqual([
      "assertPredicate",
      "refutePredicate",
      "mustBe",
      "assertNil",
      "refuteNil",
    ]);
  });

  it("counts a helper declared inside the test body once, not per call site", () => {
    const src = `
      it("inline lambda", () => {
        const assertions = (firm) => {
          expect(firm.name).toEqual("a");
          expect(firm.id).toEqual(1);
        };
        assertions(first);
        assertions(second);
      });
    `;
    expect(tsAssertionCounts(src)["inline lambda"]).toBe(2);
  });

  it("does not count an inline helper named assert* as an assertion itself", () => {
    const src = `
      it("inline assert local", () => {
        const assertBoth = () => {
          expect(a).toEqual(1);
        };
        assertBoth();
        assertBoth();
      });
    `;
    expect(tsAssertionCounts(src)["inline assert local"]).toBe(1);
  });

  it("counts an inline def-shaped assert* helper lexically and once per call site", () => {
    const src = `
      it("inline def", () => {
        function assertEqualAfterSort(a, b) {
          expect(a).toEqual(b);
          expect(b).toEqual(a);
        }
        assertEqualAfterSort(x, y);
        assertEqualAfterSort(y, z);
        assertEqualAfterSort(z, x);
      });
    `;
    expect(tsAssertionCounts(src)["inline def"]).toBe(5);
  });

  it("folds a same-file test-class method called through an instance", () => {
    const src = `
      class LegacyRouteSetTests {
        testNamedRouteMethod(): void {
          expect(a).toBe(1);
          expect(b).toBe(2);
        }
      }
      describe("LegacyRouteSetTests", () => {
        let tc: LegacyRouteSetTests;
        it("named routes array", () => {
          tc.testNamedRouteMethod();
          expect(c).toEqual(3);
        });
      });
    `;
    expect(tsAssertionCounts(src)["named routes array"]).toBe(3);
  });

  it("counts an assert-named test-class method called through an instance once", () => {
    const src = `
      class C {
        assertRouting(): void {
          expect(a).toBe(1);
          expect(b).toBe(2);
        }
      }
      describe("C", () => {
        let tc: C;
        it("routing", () => {
          tc.assertRouting();
        });
      });
    `;
    expect(tsAssertionCounts(src)["routing"]).toBe(1);
  });

  it("still expands a helper declared outside the test body per call site", () => {
    const src = `
      describe("s", () => {
        const shared = () => {
          expect(a).toEqual(1);
        };
        it("outer helper", () => {
          shared();
          shared();
        });
      });
    `;
    expect(tsAssertionCounts(src)["outer helper"]).toBe(2);
  });

  it("does not dedup repeated assertion kinds (raw count)", () => {
    const src = `
      it("three equals", () => {
        expect(a).toEqual(1);
        expect(b).toEqual(2);
        expect(c).toEqual(3);
      });
    `;
    expect(tsAssertionCounts(src)["three equals"]).toBe(3);
  });

  it("counts expects inside loops as written (static, not runtime)", () => {
    const src = `
      it("loop", () => {
        for (const x of xs) {
          expect(x).toBeTruthy();
        }
      });
    `;
    expect(tsAssertionCounts(src)["loop"]).toBe(1);
  });

  it("counts Rails custom assert helpers (query wrappers) via the assert* prefix", () => {
    const src = `
      it("helpers", () => {
        assertQueriesCount(2, () => {
          expect(rows).toHaveLength(2);
        });
        assertDifference(() => Post.count, 1, () => {});
      });
    `;
    // assertQueriesCount + inner expect + assertDifference = 3. The prefix rule
    // counts custom Rails helpers symmetrically with the Ruby side.
    expect(tsAssertionCounts(src)["helpers"]).toBe(3);
  });

  it("counts an assert helper called on the test object by its bare name", () => {
    const src = `
      it("on the test object", ({ testCase }) => {
        self().assertQueriesMatch(/SELECT/, {}, () => {});
        testCase.assertColumn(Post, "title");
        self().captureSql({}, () => {});
        other().assertColumn(Post, "title");
      });
    `;
    expect(tsAssertionCounts(src)["on the test object"]).toBe(2);
  });

  it("counts an assert helper called on the suite's tc instance, folding a same-file helper", () => {
    const src = `
      function withRouting(block: () => void) {
        assertNothingRaised(block);
      }
      it("on tc", () => {
        tc.assertRecognizes({ controller: "messages" }, "/messages");
        tc.withRouting(() => {});
        tc.setup();
      });
    `;
    expect(tsAssertionCounts(src)["on tc"]).toBe(2);
  });

  it("counts an assert helper called on the suite's t instance", () => {
    const src = `
      it("on t", async () => {
        await t.get("/parse");
        t.assertResponse(":ok");
      });
    `;
    expect(tsAssertionCounts(src)["on t"]).toBe(1);
  });

  it("counts an assert helper invoked with .call on a non-test-case host", () => {
    const src = `
      it("on c", async () => {
        await c.dispatch("action", makeRequest(), makeResponse());
        assertResponse.call(c, "forbidden");
        helper.call(c);
      });
    `;
    expect(tsAssertionCounts(src)["on c"]).toBe(1);
  });

  it("counts trails expect* assertion helpers (twins of Rails assert_* helpers)", () => {
    const src = `
      it("mixed", () => {
        expectQuotedColumnInSql(sql);
        refuteEqual(a, b);
      });
    `;
    // expectQuotedColumnInSql stands in for a Rails assert_* twin, so it counts;
    // refuteEqual counts too. = 2
    expect(tsAssertionCounts(src)["mixed"]).toBe(2);
  });

  it("recognizes minitest spec-form twins (must*/wont*/refute*) for symmetry with Ruby", () => {
    const src = `
      it("spec forms", () => {
        mustEqual(a, 1);
        wontEqual(b, 2);
        refuteNil(c);
      });
    `;
    // Mirror Ruby's must_equal/wont_equal/refute_nil (trails normally ports
    // these to expect()), so the two sides count the same assertion-kind set.
    expect(tsAssertionCounts(src)["spec forms"]).toBe(3);
  });

  it("expands same-file helper functions into the delegating test's count", () => {
    const src = `
      async function testCopyTable(conn, from, to) {
        expect(await rowCount(conn, to)).toEqual(1);
        expect(await columnNames(conn, to)).toEqual(cols);
      }
      describe("s", () => {
        it("copy table with binary column", async () => {
          await testCopyTable(conn, "binaries", "binaries2");
        });
      });
    `;
    // Body delegates entirely to the helper (0 direct); expansion folds in the
    // helper's 2 expects. This is the copy_table symmetry trap: the Ruby side
    // must expand test_copy_table to the same 2, or a false mismatch appears.
    expect(tsAssertionCounts(src)["copy table with binary column"]).toBe(2);
  });

  it("counts a block passed to a helper lexically, plus the helper body once", () => {
    const src = `
      const testCopyTable = async (conn, from, to, block) => {
        expect(a).toEqual(1);
        await block?.();
      };
      it("with block", async () => {
        await testCopyTable(conn, "x", "y", async () => {
          expect(b).toBeNull();
        });
      });
    `;
    // helper body expect (1) + lexical block expect (1) = 2
    expect(tsAssertionCounts(src)["with block"]).toBe(2);
  });

  it("expands helpers recursively through sub-helpers (depth-capped)", () => {
    const src = `
      function doDumpIndexAssertionsForOneIndex() {
        expect(a).toEqual(1);
        expect(b).toEqual(2);
      }
      function doDumpIndexTestsForSchema() {
        expect(top).toBeTruthy();
        doDumpIndexAssertionsForOneIndex();
        doDumpIndexAssertionsForOneIndex();
      }
      it("dump indexes for schema one", () => {
        doDumpIndexTestsForSchema();
      });
    `;
    // top expect (1) + 2 sub-helper calls × 2 expects = 5
    expect(tsAssertionCounts(src)["dump indexes for schema one"]).toBe(5);
  });

  it("guards against helper recursion cycles", () => {
    const src = `
      function ping() { expect(a).toEqual(1); pong(); }
      function pong() { expect(b).toEqual(2); ping(); }
      it("cyclic", () => { ping(); });
    `;
    // ping(1) → pong(1) → ping is on the path (skipped) = 2, no infinite loop
    expect(tsAssertionCounts(src)["cyclic"]).toBe(2);
  });

  it("ignores assertion look-alikes and non-assertion identifiers", () => {
    const src = `
      it("lookalikes", () => {
        const assertion = build();   // 'assert'+ 'ion' — no boundary
        assertion.run();
        asserted();                  // 'assert' + 'ed' — no boundary
        expectation();               // 'expect' + 'ation' — no boundary
        expect(v).toBe(1);           // the only real assertion
      });
    `;
    expect(tsAssertionCounts(src)["lookalikes"]).toBe(1);
  });

  it("resolves a same-named helper to the caller's own suite, not a sibling's", () => {
    const src = `
      describe("a", () => {
        function checkRow() {
          expect(a).toEqual(1);
        }
        it("one", () => {
          checkRow();
        });
      });
      describe("b", () => {
        function checkRow() {
          expect(a).toEqual(1);
          expect(b).toEqual(2);
          expect(c).toEqual(3);
        }
        it("three", () => {
          checkRow();
        });
      });
    `;
    const counts = tsAssertionCounts(src);
    expect(counts["one"]).toBe(1);
    expect(counts["three"]).toBe(3);
  });

  it("lets a suite-local helper shadow a file-level one of the same name", () => {
    const src = `
      function checkRow() {
        expect(a).toEqual(1);
      }
      describe("inner", () => {
        function checkRow() {
          expect(a).toEqual(1);
          expect(b).toEqual(2);
        }
        it("shadowed", () => {
          checkRow();
        });
      });
      it("outer", () => {
        checkRow();
      });
    `;
    const counts = tsAssertionCounts(src);
    expect(counts["shadowed"]).toBe(2);
    expect(counts["outer"]).toBe(1);
  });

  it("still expands an unambiguous helper defined in a sibling scope", () => {
    const src = `
      describe("defs", () => {
        function checkRow() {
          expect(a).toEqual(1);
          expect(b).toEqual(2);
        }
      });
      describe("use", () => {
        it("sibling", () => {
          checkRow();
        });
      });
    `;
    // Nothing lexically encloses the call, but the single definition is
    // unambiguous — the pre-scope flat behavior is preserved.
    expect(tsAssertionCounts(src)["sibling"]).toBe(2);
  });

  it("resolves a sub-helper from the calling helper's own scope", () => {
    const src = `
      function leaf() {
        expect(a).toEqual(1);
      }
      describe("outer", () => {
        function leaf() {
          expect(a).toEqual(1);
          expect(b).toEqual(2);
        }
        function branch() {
          leaf();
        }
        it("nested", () => {
          branch();
        });
      });
    `;
    // branch() -> leaf() must pick the suite-local leaf (2), not the file one.
    expect(tsAssertionCounts(src)["nested"]).toBe(2);
  });
});

/** Index a file's extracted tests by description → assertionKinds. */
function tsAssertionKinds(source: string, relPath = "packages/activerecord/test/cases/x.test.ts") {
  const info = extractTestsFromSource(source, relPath);
  const out: Record<string, string[] | undefined> = {};
  for (const tc of info.testCases) out[tc.description] = tc.assertionKinds;
  return out;
}

describe("TS extractor assertion-kind collection", () => {
  it("records the terminal matcher of each expect(...) chain", () => {
    const src = `
      it("matchers", () => {
        expect(a).toEqual(1);
        expect(b).toBeNull();
      });
    `;
    expect(tsAssertionKinds(src)["matchers"]).toEqual(["toEqual", "toBeNull"]);
  });

  it("folds a .not chain into a not: token", () => {
    const src = `
      it("negated", () => {
        expect(a).not.toBeNull();
        expect(b).not.toEqual(2);
      });
    `;
    expect(tsAssertionKinds(src)["negated"]).toEqual(["not:toBeNull", "not:toEqual"]);
  });

  it("does not dedup repeated matchers (raw histogram input)", () => {
    const src = `
      it("repeats", () => {
        expect(a).toEqual(1);
        expect(b).toEqual(2);
      });
    `;
    expect(tsAssertionKinds(src)["repeats"]).toEqual(["toEqual", "toEqual"]);
  });

  it("records a helper callee by its own name", () => {
    const src = `
      it("helpers", () => {
        assertQueriesCount(2, () => {
          expect(rows).toHaveLength(2);
        });
        refuteEqual(a, b);
      });
    `;
    expect(tsAssertionKinds(src)["helpers"]).toEqual([
      "assertQueriesCount",
      "toHaveLength",
      "refuteEqual",
    ]);
  });

  it("expands same-file helper bodies into the delegating test's kinds", () => {
    const src = `
      function testCopyTable(conn, to) {
        expect(rowCount(conn, to)).toEqual(1);
        expect(columnNames(conn, to)).toBeNull();
      }
      it("copy table", () => {
        testCopyTable(conn, "binaries2");
      });
    `;
    // Symmetric with assertionCount's helper expansion: the delegating test's
    // kinds fold in the helper body's matchers so the histogram is comparable.
    expect(tsAssertionKinds(src)["copy table"]).toEqual(["toEqual", "toBeNull"]);
  });
});

/** Index a file's extracted tests by description → assertionValues. */
function tsAssertionValues(source: string, relPath = "packages/activerecord/test/cases/x.test.ts") {
  const info = extractTestsFromSource(source, relPath);
  const out: Record<string, (string | null)[] | undefined> = {};
  for (const tc of info.testCases) out[tc.description] = tc.assertionValues;
  return out;
}

describe("TS extractor assertion-value collection", () => {
  it("captures literal matcher arguments as tagged tokens, lockstep with kinds", () => {
    const src = `
      it("literals", () => {
        expect(a).toEqual(5);
        expect(b).toEqual("hi");
        expect(c).toEqual(true);
        expect(d).toBeNull();
      });
    `;
    // toBeNull() has no argument → null slot; length matches assertionKinds.
    expect(tsAssertionValues(src)["literals"]).toEqual(["n:5", "s:hi", "b:true", null]);
  });

  it("captures Symbol.for as a symbol token", () => {
    const src = `
      it("symbols", () => {
        expect(x).toBe(Symbol.for("sym"));
        expect(x).toBe(Symbol.for(name));
      });`;
    expect(tsAssertionValues(src)["symbols"]).toEqual(["y:sym", null]);
  });

  it("captures negative numeric literals", () => {
    const src = `
      it("neg", () => {
        expect(a).toEqual(-3);
      });
    `;
    expect(tsAssertionValues(src)["neg"]).toEqual(["n:-3"]);
  });

  it("keeps a numeric literal's source spelling so a Rails float still matches", () => {
    const src = `
      it("nums", () => {
        expect(a).toEqual(946684800.0);
        expect(b).toEqual(1_000);
        expect(c).toEqual(-1.50);
      });
    `;
    expect(tsAssertionValues(src)["nums"]).toEqual(["n:946684800.0", "n:1000", "n:-1.50"]);
  });

  it("folds null and undefined matcher args to the x:nil token", () => {
    const src = `
      it("nils", () => {
        expect(a).toEqual(null);
        expect(b).toEqual(undefined);
      });
    `;
    expect(tsAssertionValues(src)["nils"]).toEqual(["x:nil", "x:nil"]);
  });

  it("emits null for a non-literal (variable/expression) matcher argument", () => {
    const src = `
      it("computed", () => {
        expect(a).toEqual(expected);
        expect(b).toEqual(1 + 2);
        expect(c).toEqual(7);
      });
    `;
    expect(tsAssertionValues(src)["computed"]).toEqual([null, null, "n:7"]);
  });

  it("captures values through helper expansion in lockstep with kinds", () => {
    const src = `
      function checkRow() {
        expect(a).toEqual(1);
        expect(b).toEqual(2);
      }
      it("delegates", () => {
        checkRow();
      });
    `;
    expect(tsAssertionValues(src)["delegates"]).toEqual(["n:1", "n:2"]);
  });

  it("collects an inline helper's kinds once, not per call site", () => {
    const src = `
      it("inline kinds", () => {
        const assertions = () => {
          expect(a).toEqual(1);
        };
        assertions();
        assertions();
      });
    `;
    expect(tsAssertionKinds(src)["inline kinds"]).toEqual(["toEqual"]);
  });

  it("emits null value for a non-value-bearing helper callee kind", () => {
    const src = `
      it("callee", () => {
        assertQueriesCount(2, () => {});
      });
    `;
    // assertQueriesCount normalizes to no canonical value-bearing kind → null.
    expect(tsAssertionValues(src)["callee"]).toEqual([null]);
  });

  it("captures the mapped expected arg for value-bearing helper callees", () => {
    const src = `
      it("helpers", () => {
        assertSame(5, actual);
        refuteEqual("hi", b);
        assertIncludes(coll, "member");
        assertSame(other, actual);
      });
    `;
    // assertSame/refuteEqual take arg 0; the *Includes membership family takes
    // arg 1 (the member); a non-literal arg 0 → null. Lockstep with 4 kinds.
    expect(tsAssertionValues(src)["helpers"]).toEqual(["n:5", "s:hi", "s:member", null]);
  });
});

describe("TS extractor toChange kinds", () => {
  it("names toChange with from/to as toChangeFromTo, and every other toChange as toChange", () => {
    const src = `
      it("changes", async () => {
        await expect(fn).toChange(read, { to: 1 });
        await expect(fn).toChange(read, { from: 0, to: 1 });
        await expect(fn).toChange(read);
        await expect(fn).toChange(read, { by: 1 });
        await expect(fn).not.toChange(read);
      });
    `;
    const info = extractTestsFromSource(src, "packages/mini-magick/test/x.test.ts");
    expect(info.testCases[0].assertionKinds).toEqual([
      "toChangeFromTo",
      "toChangeFromTo",
      "toChange",
      "toChange",
      "not:toChange",
    ]);
  });
});
