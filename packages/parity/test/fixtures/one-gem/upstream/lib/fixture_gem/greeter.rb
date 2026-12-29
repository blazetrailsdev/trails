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
      raise TypeError, "no erb greeting" if text == "erb"
      raise TypeError, "set one with `Greeter.setup do |c| end`" if text == ""

      "#{text}, #{@name}"
    end
  end
end
