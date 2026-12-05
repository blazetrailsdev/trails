# frozen_string_literal: true

module FixtureGem
  class Greeter
    def initialize(name)
      @name = name
    end

    def greet(greeting = "Hello")
      "#{greeting}, #{@name}"
    end
  end
end
