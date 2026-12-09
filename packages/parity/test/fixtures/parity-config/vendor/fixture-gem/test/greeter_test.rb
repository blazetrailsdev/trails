# frozen_string_literal: true

class GreeterTest < ActiveSupport::TestCase
  test "greets by name" do
    assert_equal "Hello, Ada", FixtureGem::Greeter.new("Ada").greet
  end
end
