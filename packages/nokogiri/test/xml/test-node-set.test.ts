import { describe, it, expect } from "vitest";
import { Document } from "../../lib/xml/document.js";
import { NodeSet } from "../../lib/xml/node-set.js";

const STAFF = `<?xml version="1.0"?><staff>${[1, 2, 3, 4, 5]
  .map(
    (i) =>
      `<employee><employeeId>EMP000${i}</employeeId><address domestic="${i === 5 ? "No" : "Yes"}"/></employee>`,
  )
  .join("")}</staff>`;

describe("TestNodeSet", () => {
  describe("Nokogiri::XML::NodeSet", () => {
    const setup = () => {
      const xml = Document.parse(STAFF);
      return { xml, list: xml.css("employee") };
    };

    describe("#filter", () => {
      it("finds all nodes that match the expression", () => {
        const { xml } = setup();
        const list = xml.css("address").filter('*[domestic="Yes"]');
        expect(list.map((n) => n.get("domestic"))).toEqual(Array(4).fill("Yes"));
      });
    });

    for (const method of ["attribute", "attr", "set"] as const) {
      describe(`#${method}`, () => {
        it("sets the attribute value", () => {
          const { list } = setup();
          for (const e of list) expect(e.get("foo")).toBeNull();

          list[method]("foo", "bar");
          for (const e of list) expect(e.get("foo")).toBe("bar");
        });

        it("sets the attribute value given a block", () => {
          const { list } = setup();
          for (const e of list) expect(e.get("foo")).toBeNull();

          list[method]("foo", null, (e) => e.atCss("employeeId")!.text());
          for (const e of list) expect(e.get("foo")).toBe(e.atCss("employeeId")!.text());
        });

        it("sets the attribute value given a hash", () => {
          const { list } = setup();
          for (const e of list) expect(e.get("foo")).toBeNull();

          list[method]({ foo: "bar" });
          for (const e of list) expect(e.get("foo")).toBe("bar");
        });
      });
    }

    it("#attr on XML gets attribute from first node", () => {
      const doc = Document.parse("<root><child name='ruby' /><child name='python' /></root>");
      const children = doc.css("child");

      expect(children.attr("name")).not.toBeNull();
      expect(children.attr("name")).toBe(children.first()!.attribute("name"));
    });

    it("#attribute with no args gets attribute from first node", () => {
      const { list } = setup();
      list.first()!.set("foo", "bar");
      expect(list.attribute("foo")).toBe(list.first()!.attribute("foo"));
    });

    it("#attribute with no args on empty set", () => {
      const set = new NodeSet(new Document());
      expect(set.attribute("foo")).toBeNull();
    });

    describe("#pop", () => {
      it("returns the last element and mutates the set", () => {
        const { xml } = setup();
        const set = xml.xpath("//employee");
        const last = set.last();
        expect(set.pop()).toBe(last);
      });

      it("returns nil for an empty set", () => {
        const { xml } = setup();
        const set = new NodeSet(xml);
        expect(set.pop()).toBeNull();
      });
    });

    describe("#shift", () => {
      it("returns the first element and mutates the set", () => {
        const { xml } = setup();
        const set = xml.xpath("//employee");
        const first = set.first();
        expect(set.shift()).toBe(first);
      });

      it("returns nil for an empty set", () => {
        const { xml } = setup();
        const set = new NodeSet(xml);
        expect(set.shift()).toBeNull();
      });
    });

    it("#inspect", () => {
      const { xml } = setup();
      const employees = xml.search("//employee");
      const inspected = employees.inspect();

      expect(inspected).toBe(`[${employees.map((node) => node.inspect()).join(", ")}]`);
    });

    it("to_ary", () => {
      const { xml } = setup();
      const nodeSet = xml.search("//employee");
      expect(nodeSet).toBeTruthy();
      let foo: unknown[] = [];
      foo = [...foo, ...nodeSet.toAry()];
      expect(foo.length).toBe(nodeSet.length);
    });

    describe("#wrap", () => {
      it("wraps each node within a reified copy of the tag passed", () => {
        const { xml } = setup();
        const employees = xml.css("employee");
        const rval = employees.wrap("<wrapper/>");
        const wrappers = xml.css("wrapper");

        expect(rval).toBe(employees);
        expect(wrappers.length).toBe(employees.length);
        for (const employee of employees) expect(employee.parent!.name).toBe("wrapper");
        for (const wrapper of wrappers) {
          expect(wrapper.parent!.name).toBe("staff");
          expect(wrapper.children.length).toBe(1);
          expect(wrapper.children.first()!.name).toBe("employee");
        }
      });

      // BLOCKED: nokogiri-libxml2-wasm-export-missing-c-functions
      it.skip("wraps each node within a dup of the Node argument", () => {
        const { xml } = setup();
        const employees = xml.css("employee");
        const rval = employees.wrap(xml.createElement("wrapper"));
        const wrappers = xml.css("wrapper");

        expect(rval).toBe(employees);
        expect(wrappers.length).toBe(employees.length);
        for (const employee of employees) expect(employee.parent!.name).toBe("wrapper");
        for (const wrapper of wrappers) {
          expect(wrapper.parent!.name).toBe("staff");
          expect(wrapper.children.length).toBe(1);
          expect(wrapper.children.first()!.name).toBe("employee");
        }
      });
    });
  });
});
