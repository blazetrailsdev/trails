const CORE =
  "describe context feature scenario background it specify example its fit fdescribe fcontext fspecify fexample " +
  "xit xdescribe xcontext xspecify xexample pending skip focus before after around prepend_before append_before " +
  "prepend_after append_after let let! subject subject! is_expected described_class shared_examples " +
  "shared_examples_for shared_context include_examples include_context it_behaves_like it_should_behave_like";

const EXPECTATIONS =
  "expect aggregate_failures all be change changing contain_exactly containing_exactly cover covering end_with " +
  "ending_with eq eq_to eql equal exist existing include including match matching match_array output raise_error " +
  "raise_exception raising respond_to responding_to satisfy satisfying start_with starting_with throw_symbol " +
  "throwing yield_control yield_with_args yield_with_no_args yield_successive_args yielding_control " +
  "yielding_with_args yielding_with_no_args yielding_successive_args";

const MOCKS =
  "allow allow_any_instance_of expect_any_instance_of have_received receive receive_messages receive_message_chain";

const DOUBLES =
  "any_args anything array_excluding array_including boolean class_double class_spy double duck_type hash_excluding " +
  "hash_including hide_const instance_double instance_of instance_spy kind_of no_args object_double object_spy spy " +
  "stub_const without_partial_double_verification";

const RAILS =
  "be_a_new be_new_record be_routable be_valid broadcast_to enqueue_email enqueue_job enqueue_mail " +
  "have_been_enqueued have_been_performed have_broadcasted_to have_enqueued_email have_enqueued_job " +
  "have_enqueued_mail have_http_status have_no_streams have_performed_job have_rejected_connection " +
  "have_reported_error have_stream have_stream_for have_stream_from perform_job redirect_to render_template " +
  "route_to send_email";

const RAILS_HELPERS = "assign helper rendered stub_template";

const DYNAMIC =
  /^(?:(?:be|have)_\w+\??|an?_(?:string|hash|collection|object|instance|value|kind|block|range|falsey|falsy|nil|truthy)\w*)$/;

const CHAINED = new Set(
  (
    "to not_to to_not and or and_call_original and_invoke and_raise and_return and_throw and_wrap_original and_yield " +
    "at at_least at_most at_priority by by_at_least by_at_most exactly exclusive from inclusive never of on on_queue " +
    "once ordered percent_of thrice time times to_stderr to_stderr_from_any_process to_stdout " +
    "to_stdout_from_any_process twice with with_message within > < >= <= == === =~"
  ).split(" "),
);

const FACTORIES =
  /^(?:(?:create|build|build_stubbed|attributes_for)(?:_list|_pair)?|generate(?:_list)?)$/;

interface RspecMethod {
  gem: string;
  isChainable: boolean;
}

const METHODS = new Map<string, RspecMethod>(
  (
    [
      [CORE, "rspec-core", false],
      [EXPECTATIONS, "rspec-expectations", true],
      [MOCKS, "rspec-mocks", true],
      [DOUBLES, "rspec-mocks", false],
      [RAILS, "rspec-rails", true],
      [RAILS_HELPERS, "rspec-rails", false],
      ["is_expected", "rspec-core", true],
    ] as const
  ).flatMap(([names, gem, isChainable]) =>
    names.split(" ").map((name): [string, RspecMethod] => [name, { gem, isChainable }]),
  ),
);

export function rspecMethod(name: string): RspecMethod | undefined {
  const isDynamic = DYNAMIC.test(name);
  return METHODS.get(name) ?? (isDynamic ? METHODS.get("expect") : undefined);
}

export const isChained = (name: string): boolean => CHAINED.has(name);

export const isFactory = (name: string): boolean => FACTORIES.test(name);
