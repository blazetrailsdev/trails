# frozen_string_literal: true

module FixtureGem
  class Greeter
    def initialize(name)
      @name = name
    end

    def greet(greeting = "Hello")
      shout(tidy(greeting))
    end

    def shout(text)
      "#{text}, #{@name}"
    end

    private

    def tidy(text)
      text.strip
    end

    def method_missing(name, *args)
      [name, args]
    end

    def respond_to_missing?(name, include_private = false)
      include_private
    end
  end
end
