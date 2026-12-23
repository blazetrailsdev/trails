# frozen_string_literal: true

module FixtureGem
  class Greeter
    def initialize(name)
      @name = name
    end

    def greet(greeting = "Hello")
      shout(greeting)
    end

    def shout(text)
      "#{text}, #{@name}"
    end
  end
end
