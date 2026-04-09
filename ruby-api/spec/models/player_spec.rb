require 'rails_helper'

RSpec.describe Player, type: :model do
  # ---------- Validations & Associations ----------

  describe 'validations' do
    it { is_expected.to validate_presence_of(:name) }
    it { is_expected.to validate_length_of(:name).is_at_most(255) }
  end

  describe 'associations' do
    it { is_expected.to have_many(:playthroughs).dependent(:destroy) }
  end

  describe 'dependent destroy' do
    it 'destroys all associated playthroughs when the player is destroyed' do
      player = create(:player)
      create_list(:playthrough, 3, player: player)
      expect { player.destroy }.to change(Playthrough, :count).by(-3)
    end
  end

  # ---------- .weekly_summary ----------

  describe '.weekly_summary' do
    let(:this_week) { Date.current }

    context 'when a player has playthroughs in the current week' do
      let!(:player) { create(:player) }

      before do
        create(:playthrough, player: player, score: 300, time_spent: 120)
        create(:playthrough, player: player, score: 700, time_spent: 180)
      end

      it 'sums score and duration for the player' do
        result = Player.weekly_summary(this_week)
        expect(result.length).to eq(1)
        expect(result.first.id).to eq(player.id)
        expect(result.first.total_score.to_i).to eq(1000)
        expect(result.first.total_duration.to_i).to eq(300)
      end
    end

    context 'with two players' do
      let!(:alice) { create(:player, name: 'Alice') }
      let!(:bob)   { create(:player, name: 'Bob')   }

      before do
        create(:playthrough, player: alice, score: 400, time_spent: 600)
        create(:playthrough, player: bob,   score: 900, time_spent: 100)
      end

      it 'defaults to ordering by total_score descending' do
        result = Player.weekly_summary(this_week)
        expect(result.first.id).to eq(bob.id)
      end

      it 'orders by total_duration descending when sort_by=duration' do
        result = Player.weekly_summary(this_week, sort_by: 'duration')
        expect(result.first.id).to eq(alice.id)
      end
    end

    context 'when no playthroughs exist in the week' do
      before { create(:player) }

      it 'returns an empty collection' do
        expect(Player.weekly_summary(this_week)).to be_empty
      end
    end
  end

  # ---------- .impact_report ----------

  describe '.impact_report' do
    context 'when a player has multiple playthroughs' do
      let!(:player) { create(:player) }

      before do
        first = create(:playthrough, player: player, score: 100)
        first.update_columns(created_at: 2.hours.ago)
        create(:playthrough, player: player, score: 900)
      end

      it 'calculates impact as best_score minus first_score' do
        expect(Player.impact_report.first.impact.to_i).to eq(800)
      end
    end

    context 'when a player has only one playthrough' do
      let!(:player) { create(:player) }

      before { create(:playthrough, player: player, score: 500) }

      it 'returns an impact of 0' do
        expect(Player.impact_report.first.impact.to_i).to eq(0)
      end
    end

    context 'when a player has no playthroughs' do
      before { create(:player) }

      it 'excludes the player from the report' do
        expect(Player.impact_report).to be_empty
      end
    end

    context 'with multiple players at different impact levels' do
      let!(:alice) { create(:player, name: 'Alice') }
      let!(:bob)   { create(:player, name: 'Bob')   }

      before do
        first_a = create(:playthrough, player: alice, score: 100)
        first_a.update_columns(created_at: 2.hours.ago)
        create(:playthrough, player: alice, score: 800) # impact: 700

        first_b = create(:playthrough, player: bob, score: 200)
        first_b.update_columns(created_at: 2.hours.ago)
        create(:playthrough, player: bob, score: 500)   # impact: 300
      end

      it 'returns players ordered by impact descending' do
        expect(Player.impact_report.map(&:name)).to eq(%w[Alice Bob])
      end

      it 'returns correct impact values' do
        result = Player.impact_report
        expect(result.find { |r| r.name == 'Alice' }.impact.to_i).to eq(700)
        expect(result.find { |r| r.name == 'Bob'   }.impact.to_i).to eq(300)
      end
    end
  end

  # ---------- .weekly_summary (boundaries & sort fallback) ----------

  describe '.weekly_summary boundaries' do
    let(:monday) { Date.current.beginning_of_week(:monday) }
    let!(:player) { create(:player) }

    it 'includes a playthrough whose created_at is exactly at the week start' do
      pt = create(:playthrough, player: player, score: 100)
      pt.update_columns(created_at: monday.beginning_of_day.utc)
      expect(Player.weekly_summary(monday).length).to eq(1)
    end

    it 'excludes a playthrough whose created_at is exactly at the week end (exclusive upper bound)' do
      pt = create(:playthrough, player: player, score: 100)
      pt.update_columns(created_at: (monday + 7.days).beginning_of_day.utc)
      expect(Player.weekly_summary(monday)).to be_empty
    end

    it 'falls back to ordering by score when sort_by is unrecognised' do
      alice = create(:player, name: 'Alice')
      bob   = create(:player, name: 'Bob')
      create(:playthrough, player: alice, score: 200, time_spent: 50)
      create(:playthrough, player: bob,   score: 800, time_spent: 50)
      result = Player.weekly_summary(monday, sort_by: 'nonsense')
      expect(result.first.name).to eq('Bob')
    end
  end

  # ---------- .weekly_impact_report ----------

  describe '.weekly_impact_report' do
    let(:this_week) { Date.current }
    let(:monday)    { Date.current.beginning_of_week(:monday).beginning_of_day.utc }

    context 'when a player has multiple playthroughs in the week' do
      let!(:player) { create(:player) }

      before do
        pt1 = create(:playthrough, player: player, score: 200)
        pt2 = create(:playthrough, player: player, score: 800)
        pt1.update_columns(created_at: monday + 1.hour)
        pt2.update_columns(created_at: monday + 2.hours)
      end

      it 'calculates weekly_impact as MAX(score) − MIN(score)' do
        result = Player.weekly_impact_report(this_week)
        expect(result.length).to eq(1)
        expect(result.first.weekly_impact.to_i).to eq(600)
      end
    end

    context 'when a player has only one playthrough in the week' do
      let!(:player) { create(:player) }

      before do
        pt = create(:playthrough, player: player, score: 500)
        pt.update_columns(created_at: monday + 1.hour)
      end

      it 'returns a weekly_impact of 0' do
        expect(Player.weekly_impact_report(this_week).first.weekly_impact.to_i).to eq(0)
      end
    end

    context 'with multiple players at different impact levels' do
      let!(:alice) { create(:player, name: 'Alice') }
      let!(:bob)   { create(:player, name: 'Bob')   }

      before do
        pt_a1 = create(:playthrough, player: alice, score: 100)
        pt_a2 = create(:playthrough, player: alice, score: 900) # weekly_impact 800
        pt_b1 = create(:playthrough, player: bob,   score: 300)
        pt_b2 = create(:playthrough, player: bob,   score: 600) # weekly_impact 300
        [pt_a1, pt_a2, pt_b1, pt_b2].each_with_index do |pt, i|
          pt.update_columns(created_at: monday + (i + 1).hours)
        end
      end

      it 'orders players by weekly_impact descending' do
        expect(Player.weekly_impact_report(this_week).map(&:name)).to eq(%w[Alice Bob])
      end

      it 'returns correct weekly_impact values' do
        result = Player.weekly_impact_report(this_week)
        expect(result.find { |r| r.name == 'Alice' }.weekly_impact.to_i).to eq(800)
        expect(result.find { |r| r.name == 'Bob'   }.weekly_impact.to_i).to eq(300)
      end
    end

    context 'when playthroughs fall entirely outside the requested week' do
      let!(:player) { create(:player) }

      before do
        pt = create(:playthrough, player: player, score: 500)
        pt.update_columns(created_at: 2.weeks.ago)
      end

      it 'excludes the player' do
        expect(Player.weekly_impact_report(this_week)).to be_empty
      end
    end

    context 'when no playthroughs exist at all' do
      before { create(:player) }

      it 'returns an empty collection' do
        expect(Player.weekly_impact_report(this_week)).to be_empty
      end
    end
  end
end
