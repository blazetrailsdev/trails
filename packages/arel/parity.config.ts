import type { PackageParityConfig } from "../parity/lib/config.js";

export default {
  sources: [{ name: "rails", version: "v8.1.4.1" }],
  units: [{ name: "arel", tsRoot: "packages/arel/lib", testRoot: "packages/arel/test/", privates: true, extraSurface: "rowless" }],
  exempt: { inlinedFromTags: "CONVERGEABLE inlined-from-tags-enroll-all", testGates: "CONVERGEABLE test-gates-enroll-all" },
  conventions: {
    arityOverrideGroups: [
      {
        reason:
          "`prepare_delete_statement` is `alias :prepare_delete_statement :prepare_update_statement` " +
          "in both to_sql.rb and mysql.rb, so the Ruby extractor records the alias with zero " +
          "positional params (the alias definition carries no signature) while the TS port spells " +
          "the real `(o)` signature it forwards to.",
        names: ["prepare_delete_statement"],
        rubyFiles: ["visitors/to_sql.rb", "visitors/mysql.rb"],
      },
      {
        reason:
          "Arel::Visitors::ToSql aliases a family of Ruby value classes to a shared " +
          "visitor body (`alias :visit_X :unsupported`, `:visit_Set :visit_Array`, " +
          "`:visit_Arel_Nodes_Quoted :visit_Arel_Nodes_Casted`), so the Ruby extractor " +
          "records each alias with zero positional params (the alias definition carries " +
          "no signature) while the TS port spells the real `(o)` / `(o, collector)` " +
          "signature it forwards to. (ToSql-only names; aliases also defined in dot.rb " +
          "live in the shared group below.)",
        names: ["visit_Arel_Nodes_Quoted", "visit_ActiveSupport_Multibyte_Chars", "visit_ActiveSupport_StringInquirer", "visit_Class", "visit_Hash", "visit_String"],
        rubyFiles: ["visitors/to_sql.rb"],
      },
      {
        reason:
          "Arel::Visitors::Dot aliases its node visitors to shared bodies " +
          "(`visit__regexp`, `visit__no_edges`, `visit__children`, `visit_String`, " +
          "`visit_Array`), so the Ruby extractor records each alias with zero positional " +
          "params (the alias definition carries no signature) while the TS port spells " +
          "the real `(o)` signature it forwards to. (Dot-only names; aliases also defined " +
          "in to_sql.rb live in the shared group below.)",
        names: ["visit_Arel_Nodes_Regexp", "visit_Arel_Nodes_NotRegexp", "visit_Arel_Nodes_CurrentRow", "visit_Arel_Nodes_Distinct", "visit_Arel_Nodes_And", "visit_Arel_Nodes_Or", "visit_Arel_Nodes_With", "visit_Integer", "visit_Arel_Nodes_SqlLiteral"],
        rubyFiles: ["visitors/dot.rb"],
      },
      {
        reason:
          "Ruby value-class visit aliases defined in BOTH to_sql.rb (alias to " +
          "`unsupported`) and dot.rb (alias to `visit_String`/`visit_Array`); the " +
          "extractor reads each alias as zero-arg in either file while the TS ports spell " +
          "the real `(o)` signature. Scoped to both files (one entry per name keeps the " +
          "override-name set globally unique).",
        names: ["visit_BigDecimal", "visit_Date", "visit_DateTime", "visit_FalseClass", "visit_Float", "visit_NilClass", "visit_Symbol", "visit_Time", "visit_TrueClass", "visit_Set"],
        rubyFiles: ["visitors/to_sql.rb", "visitors/dot.rb"],
      },
    ],
  },
} satisfies PackageParityConfig;
