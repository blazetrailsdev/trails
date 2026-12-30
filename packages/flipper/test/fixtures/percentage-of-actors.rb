# ruby packages/flipper/test/fixtures/percentage-of-actors.rb
# Each line of percentage-of-actors.jsonl is [feature name, actor ids, rows], and a
# row is [percentage, whether the gate opens, whether the expression gate opens].
$:.unshift File.expand_path("../../../../vendor/flipper/v1.5.1/lib", __dir__)
require "json"
require "flipper"

FEATURES = ["search", "new_ui", "café", "機能", "🚀 launch"]
IDS = [
  ["1"], ["User;1"], ["User;2"], ["Admin::User;42"], ["Üser;日本"], ["🙂;7"],
  ["User;10", "User;9"], ["b", "a", "B"], ["\u{1F600}", "\uFF5E"], ["é", "e\u0301", "z"],
  ["User;3", "Org;1", "Team;2"], ["日本;2", "Zoë;1", "\u{10FFFF}", "\uE000"]
]
PERCENTAGES = [0, 0.001, 0.1, 1, 5, 12.5, 25, 33.333, 41.687, 50, 66.6, 75, 90, 99.999, 100]

def open?(gate, feature, ids, values)
  gate.open?(Flipper::FeatureCheckContext.new(
    feature_name: feature,
    values: Flipper::GateValues.new(values),
    actors: ids.map { |id| Flipper::Types::Actor.new(Flipper::Actor.new(id)) }
  ))
end

lines = FEATURES.product(IDS).map do |feature, ids|
  edges = [ids.sort.join, *ids].uniq.flat_map do |id|
    bucket = Zlib.crc32("#{feature}#{id}") % 100_000
    [bucket / 1000.0, (bucket + 1) / 1000.0]
  end
  rows = (PERCENTAGES + edges).map do |percentage|
    expression = Flipper.property(:flipper_id).percentage_of_actors(percentage).value
    [
      percentage,
      open?(Flipper::Gates::PercentageOfActors.new, feature, ids, percentage_of_actors: percentage),
      open?(Flipper::Gates::Expression.new, feature, ids, expression: expression)
    ]
  end
  JSON.generate([feature, ids, rows])
end
File.write(File.join(__dir__, "percentage-of-actors.jsonl"), lines.join("\n") + "\n")
