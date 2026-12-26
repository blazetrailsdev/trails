import type { PackageParityConfig } from "../parity/lib/config.js";

const RENDERERS = 'PERMANENT: only the text renderer and the document and schema formats use it — packages/state-machines-diagram/CLAUDE.md § "Only what Graphviz needs is ported".';
const DIAGRAM_TYPES = 'PERMANENT: only the state diagram is ported — packages/state-machines-diagram/CLAUDE.md § "Only what Graphviz needs is ported".';
const RUBY_SOURCE = 'PERMANENT: it reads a condition that is a string of Ruby source — packages/state-machines/CLAUDE.md § "Ruby-source strings are not evaluated".';

export default {
  sources: [
    { name: "state-machines-diagram", version: "v0.4.0" },
    { name: "diagram", version: "v0.4.0" },
  ],
  exempt: { testGates: { "state-machines-diagram": "CONVERGEABLE state-machines-diagram-builder-specs" } },
  units: [
    {
      name: "state-machines-diagram",
      tsRoot: "packages/state-machines-diagram/lib",
      testRoot: "packages/state-machines-diagram/test/",
      testGlobs: ["packages/state-machines-diagram/test/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
    {
      name: "diagram",
      tsRoot: "packages/state-machines-diagram/lib/diagrams",
      testRoot: "packages/state-machines-diagram/test/diagrams/",
      testGlobs: ["packages/state-machines-diagram/test/diagrams/**/*.test.ts"],
      privates: true,
      extraSurface: "rowless",
      classPathSeats: true,
    },
  ],
  unportedFiles: [
    { package: "state-machines-diagram", pattern: "diagram/renderer.rb", testFile: "/diagram_renderer_test.rb", reason: RENDERERS },
    { package: "state-machines-diagram", pattern: "diagram/document.rb", reason: RENDERERS },
    { package: "state-machines-diagram", pattern: "diagram/schema_builder.rb", testFile: "/schema_builder_test.rb", reason: RENDERERS },
    { package: "state-machines-diagram", pattern: "diagram/callback_plan.rb", reason: RENDERERS },
    { testFile: "branch_callbacks_test.rb", tests: ["the text renderer shows them"], reason: RENDERERS },
    ...[
      "class_diagram.rb",
      "er_diagram.rb",
      "flowchart_diagram.rb",
      "gantt_diagram.rb",
      "gantt_diagram/calendar.rb",
      "gitgraph_diagram.rb",
      "gitgraph_diagram/refusals.rb",
      "pie_diagram.rb",
      "sectioned.rb",
      "timeline_diagram.rb",
      "elements/class_entity.rb",
      "elements/edge.rb",
      "elements/erd_attribute.rb",
      "elements/erd_entity.rb",
      "elements/erd_relationship.rb",
      "elements/gantt_section.rb",
      "elements/git_branch.rb",
      "elements/git_commit.rb",
      "elements/node.rb",
      "elements/relationship.rb",
      "elements/slice.rb",
      "elements/task.rb",
      "elements/timeline_period.rb",
      "elements/timeline_section.rb",
    ].map((pattern) => ({ package: "diagram", pattern, reason: DIAGRAM_TYPES })),
    {
      testFile: "review_test.rb",
      tests: [
        "merge of identical heads is refused without change",
        "numbers outside integer and float are type errors",
        "big decimal is a type error",
        "percentages do not overflow",
        "a total beyond float is refused without change",
        "equality is strict and agrees with hash",
        "false is a type error",
        "marshal is refused",
        "version domain",
        "integers beyond two to the 53 are refused",
        "gantt tasks take mermaid forms",
        "gantt dependencies name earlier tasks",
        "nested elements are rebuilt not trusted",
        "diff counts duplicate unkeyed elements",
        "a refused section changes nothing",
      ],
      reason: DIAGRAM_TYPES,
    },
    ...["base", "class_diagram", "elements", "er_diagram", "flowchart_diagram", "gantt_diagram", "gitgraph_diagram", "pie_diagram", "round3", "round4", "timeline_diagram"].map((name) => ({
      package: "diagram",
      testFile: `/${name}_test.rb`,
      reason: DIAGRAM_TYPES,
    })),
  ],
  conventions: {
    scopedSkipGroups: [
      { reason: RUBY_SOURCE, names: ["constant", "evaluated"], rubyFiles: ["diagram/conditions.rb"], packages: ["state-machines-diagram"] },
      { reason: RUBY_SOURCE, names: ["never?"], rubyFiles: ["diagram/introspection.rb"], packages: ["state-machines-diagram"] },
    ],
  },
} satisfies PackageParityConfig;
