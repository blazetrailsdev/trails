require "test_helper"

describe Book do
  let(:book) { Book.new }

  it "has a title" do
    _(book.title).must_be_nil
  end

  describe "#publish", :slow do
    before { book.publish }

    it("is published") { _(book).must_be :published? }
    specify "it says when"

    %w[ a b ].each do |state|
      it "publishes a #{state} book" do
      end
    end

    it { _([ 1 ].map { it }).must_equal [ 1 ] }

    def test_keeps_its_slug; end
  end
end

class BookTest < ActiveSupport::TestCase
  test "is sold" do
  end

  def test_is_lent; end

  it("is read") { }

  describe "a draft" do
    test "is hidden" do
    end

    it "is published" do
    end
  end

  def self.it_archives
    it "is archived" do
    end
  end
end
