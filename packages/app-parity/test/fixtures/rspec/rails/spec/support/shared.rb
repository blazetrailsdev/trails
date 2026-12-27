RSpec.shared_examples "sluggable" do |attribute|
  it "has a slug" do
  end

  describe "#to_param" do
    it "is the slug of its #{attribute}" do
    end
  end
end

shared_examples_for :titled do
  it "has a title" do
  end
end

shared_context "with a shelf" do
  let(:shelf) { create(:shelf) }
end

describe "a group outside a spec file" do
  it "is not run" do
  end
end
