import { describe, expect, it } from "vitest";
import { templateProblems } from "@blazetrails/browser-runtime/template-problems.ts";

const PATH = "/app/views/posts/index.html.tse";

describe("templateProblems", () => {
  it("reports nothing for a view that compiles", () => {
    expect(
      templateProblems("<h1><%= title %></h1>\n<% if (posts.length) { %>\n<% } %>\n", PATH),
    ).toEqual([]);
  });

  it("places a syntax error inside a tag on the view's own line", () => {
    const source = '<h1>Posts</h1>\n\n<p><%= linkTo("New", newPostPath() %></p>\n';
    expect(templateProblems(source, PATH)).toMatchObject([
      { path: PATH, line: 3, message: "')' expected." },
    ]);
  });

  it("places an unterminated tag on the line that opens it", () => {
    const source = "<p>one</p>\n<h1><%= posts.length %</h1>\n<p><%= two %></p>\n";
    expect(templateProblems(source, PATH)).toMatchObject([{ path: PATH, line: 2 }]);
  });

  it("keeps the column inside the line", () => {
    const source = '<p><%= linkTo("New", newPostPath() %></p>';
    const [problem] = templateProblems(source, PATH);
    expect(problem.column).toBeGreaterThan(7);
    expect(problem.column).toBeLessThanOrEqual(source.length + 1);
  });

  it("places an unclosed block on the view's last line", () => {
    const source = "<% if (posts.length === 0) { %>\n<p>None</p>";
    expect(templateProblems(source, PATH)).toEqual([
      { path: PATH, line: 2, column: 12, message: "'}' expected." },
    ]);
  });

  it("places an unclosed block on the last line of a view that ends in a newline", () => {
    const source = "<% if (posts.length === 0) { %>\n<p>None</p>\n";
    expect(templateProblems(source, PATH)).toEqual([
      { path: PATH, line: 2, column: 12, message: "'}' expected." },
    ]);
  });

  it("reports an error the TSE parser raises on the tag it names", () => {
    const [problem] = templateProblems("<p>ok</p>\n<%= formWith({}, (form) => { %>\n", PATH);
    expect(problem).toMatchObject({ path: PATH, line: 2, column: 4 });
    expect(problem.message).toMatch(/never closed/);
  });

  it("reports only the first error", () => {
    expect(templateProblems("<%= 1 + %>\n<%= 2 + %>\n", PATH)).toHaveLength(1);
  });
});
