# @blazetrails/ruby-compat — Claude guide

## racc's grammar compiler is not ported (`bin/racc`, `Racc::Grammar`)

trails ports racc's runtime, `racc/parser.rb`
(`packages/ruby-compat/lib/racc/parser.ts`), and ships the parsers racc
generated. On each racc version bump, every grammar a ported gem
ships is regenerated with Ruby's `racc` and the generated parser is ported;
trails itself never runs `racc`. The grammar compiler (`grammarfileparser.rb`,
`grammar.rb`, `state.rb`, `iset.rb`, `statetransitiontable.rb`,
`parserfilegenerator.rb`, `logfilegenerator.rb`, `sourcetext.rb`,
`debugflags.rb`, `info.rb`, `static.rb` under
`vendor/racc/v1.8.1/lib/racc/`, and `bin/racc`) is out of scope. Its
unported-files rows are permanent, as Trilogy's are, and so are the rows for
the test files that drive it: `test_racc_command.rb` (every test goes through
`assert_compile` / `assert_debugfile` / `assert_output_unchanged`,
`test/helper.rb`), `test_grammar.rb`, `test_grammar_file_parser.rb`,
`test_chk_y.rb`, `test_scan_y.rb` and `test_parser_text.rb`.
