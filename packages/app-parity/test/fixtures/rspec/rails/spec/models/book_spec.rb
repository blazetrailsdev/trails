require "rails_helper"

RSpec.describe Book, type: :model do
  subject(:book) { build(:book) }

  before { skip "no database" if ENV["CI"] }

  it { is_expected.to validate_presence_of(:title) }
  it { is_expected.to belong_to(:shelf).with({ optional: true }) }
  it_behaves_like "sluggable", :title do
    it "keeps the slug of a published book" do
    end
  end
  include_examples :titled
  include_context "with a shelf"
  it_behaves_like "a gem's record"

  shared_examples "a price" do |currency|
    specify("is in #{currency}") { expect(book.price).to be_a(Money) }
  end

  describe "#publish", :aggregate_failures do
    context "when the book has pages" do
      it "is published" do
        expect(book.publish).to be(true)
      end

      %w[draft trashed].each do |state|
        it "publishes a #{state} book" do
        end
      end

      it_should_behave_like "a price", "EUR"
    end

    context "when the book is empty" do
      it "is not published"
      xit "says why" do
      end
    end
  end

  its(:pages) { is_expected.to be_empty }

  def example(title) = title
end
