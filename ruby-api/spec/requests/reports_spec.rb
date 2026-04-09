require 'rails_helper'

RSpec.describe 'Reports API', type: :request do
  describe 'GET /weekly_summary' do
    let(:week_param) { Date.current.to_s }

    context 'when players have playthroughs in the given week' do
      let!(:alice) { create(:player, name: 'Alice') }
      let!(:bob)   { create(:player, name: 'Bob')   }

      before do
        create(:playthrough, player: alice, score: 400, time_spent: 200)
        create(:playthrough, player: alice, score: 600, time_spent: 100)
        create(:playthrough, player: bob,   score: 300, time_spent: 500)
      end

      it 'returns 200 with aggregated totals' do
        get "/weekly_summary?week=#{week_param}"
        expect(response).to have_http_status(:ok)
        alice_row = JSON.parse(response.body).find { |r| r['name'] == 'Alice' }
        expect(alice_row['total_score'].to_i).to eq(1000)
        expect(alice_row['total_duration'].to_i).to eq(300)
      end

      it 'defaults to ordering by score descending' do
        get "/weekly_summary?week=#{week_param}"
        first_name = JSON.parse(response.body).first['name']
        expect(first_name).to eq('Alice')
      end

      it 'supports sort=duration' do
        get "/weekly_summary?week=#{week_param}&sort=duration"
        first_name = JSON.parse(response.body).first['name']
        expect(first_name).to eq('Bob')
      end
    end

    context 'when no playthroughs exist for the given week' do
      before { create(:player) }

      it 'returns an empty array' do
        get '/weekly_summary'
        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq([])
      end
    end

    it 'defaults to the current week when no week param is given' do
      player = create(:player)
      create(:playthrough, player: player, score: 300, time_spent: 100)
      get '/weekly_summary'
      expect(response).to have_http_status(:ok)
      expect(JSON.parse(response.body).length).to eq(1)
    end

    it 'excludes playthroughs that belong to a different week' do
      player = create(:player)
      pt = create(:playthrough, player: player, score: 300, time_spent: 100)
      pt.update_columns(created_at: 2.weeks.ago)
      get "/weekly_summary?week=#{week_param}"
      expect(JSON.parse(response.body)).to eq([])
    end

    it 'treats an unrecognised sort param as sort by score' do
      alice = create(:player, name: 'Alice')
      bob   = create(:player, name: 'Bob')
      create(:playthrough, player: alice, score: 200, time_spent: 500)
      create(:playthrough, player: bob,   score: 800, time_spent: 50)
      get "/weekly_summary?week=#{week_param}&sort=unknown"
      expect(JSON.parse(response.body).first['name']).to eq('Bob')
    end

    it 'returns 400 for an invalid week format' do
      get '/weekly_summary?week=not-a-date'
      expect(response).to have_http_status(:bad_request)
    end
  end

  describe 'GET /impact_report' do
    context 'when players have playthroughs' do
      let!(:alice) { create(:player, name: 'Alice') }
      let!(:bob)   { create(:player, name: 'Bob')   }
      let!(:carol) { create(:player, name: 'Carol') } # no playthroughs

      before do
        # alice: first=100, best=800 → impact 700
        first_a = create(:playthrough, player: alice, score: 100)
        first_a.update_columns(created_at: 2.hours.ago)
        create(:playthrough, player: alice, score: 800)

        # bob: first=200, best=500 → impact 300
        first_b = create(:playthrough, player: bob, score: 200)
        first_b.update_columns(created_at: 2.hours.ago)
        create(:playthrough, player: bob, score: 500)
      end

      it 'returns 200 with players sorted by impact descending' do
        get '/impact_report'
        expect(response).to have_http_status(:ok)
        rows = JSON.parse(response.body)
        expect(rows.map { |r| r['name'] }).to eq(%w[Alice Bob])
        expect(rows.find { |r| r['name'] == 'Alice' }['impact'].to_i).to eq(700)
        expect(rows.find { |r| r['name'] == 'Bob'   }['impact'].to_i).to eq(300)
      end

      it 'excludes players with no playthroughs' do
        get '/impact_report'
        names = JSON.parse(response.body).map { |r| r['name'] }
        expect(names).not_to include('Carol')
      end
    end

    context 'when a player has only one playthrough' do
      let!(:player) { create(:player) }

      before { create(:playthrough, player: player, score: 500) }

      it 'includes the player with an impact of 0' do
        get '/impact_report'
        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body).first['impact'].to_i).to eq(0)
      end
    end

    context 'when no players have playthroughs' do
      before { create(:player) }

      it 'returns an empty array' do
        get '/impact_report'
        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq([])
      end
    end
  end

  describe 'GET /weekly_impact_report' do
    let(:week_param) { Date.current.to_s }
    let(:monday)     { Date.current.beginning_of_week(:monday).beginning_of_day.utc }

    context 'when players have multiple playthroughs in the given week' do
      let!(:alice) { create(:player, name: 'Alice') }
      let!(:bob)   { create(:player, name: 'Bob')   }

      before do
        pt_a1 = create(:playthrough, player: alice, score: 100)
        pt_a2 = create(:playthrough, player: alice, score: 900) # weekly_impact 800
        pt_b1 = create(:playthrough, player: bob,   score: 200)
        pt_b2 = create(:playthrough, player: bob,   score: 500) # weekly_impact 300
        [pt_a1, pt_a2, pt_b1, pt_b2].each_with_index do |pt, i|
          pt.update_columns(created_at: monday + (i + 1).hours)
        end
      end

      it 'returns 200 with weekly_impact values' do
        get "/weekly_impact_report?week=#{week_param}"
        expect(response).to have_http_status(:ok)
        alice_row = JSON.parse(response.body).find { |r| r['name'] == 'Alice' }
        expect(alice_row['weekly_impact'].to_i).to eq(800)
      end

      it 'orders players by weekly_impact descending' do
        get "/weekly_impact_report?week=#{week_param}"
        names = JSON.parse(response.body).map { |r| r['name'] }
        expect(names).to eq(%w[Alice Bob])
      end
    end

    context 'when a player has only one playthrough in the week' do
      let!(:player) { create(:player) }

      before do
        pt = create(:playthrough, player: player, score: 500)
        pt.update_columns(created_at: monday + 1.hour)
      end

      it 'includes the player with a weekly_impact of 0' do
        get "/weekly_impact_report?week=#{week_param}"
        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body).first['weekly_impact'].to_i).to eq(0)
      end
    end

    context 'when playthroughs are outside the requested week' do
      let!(:player) { create(:player) }

      before do
        pt = create(:playthrough, player: player, score: 500)
        pt.update_columns(created_at: 2.weeks.ago)
      end

      it 'returns an empty array' do
        get "/weekly_impact_report?week=#{week_param}"
        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq([])
      end
    end

    context 'when no playthroughs exist' do
      before { create(:player) }

      it 'returns an empty array' do
        get '/weekly_impact_report'
        expect(response).to have_http_status(:ok)
        expect(JSON.parse(response.body)).to eq([])
      end
    end

    it 'defaults to the current week when no week param is given' do
      player = create(:player)
      pt = create(:playthrough, player: player, score: 400)
      pt.update_columns(created_at: monday + 1.hour)
      get '/weekly_impact_report'
      expect(response).to have_http_status(:ok)
      expect(JSON.parse(response.body).length).to eq(1)
    end

    it 'returns 400 for an invalid week format' do
      get '/weekly_impact_report?week=not-a-date'
      expect(response).to have_http_status(:bad_request)
    end
  end
end
