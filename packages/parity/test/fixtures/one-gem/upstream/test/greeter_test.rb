# frozen_string_literal: true

class GreeterTest < Minitest::Test
  def test_greets_by_name
    assert_equal "Hello, Ada", FixtureGem::Greeter.new("Ada").greet
  end
end
