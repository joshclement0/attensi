require 'rails_helper'

RSpec.describe 'Playthroughs API', type: :request do
  let!(:player) { create(:player) }
  let(:valid_params) do
    { playthrough: { started_at: 1.hour.ago.iso8601, score: 500, time_spent: 120 } }
  end

  describe 'GET /players/:player_id/playthroughs' do
    it 'returns 200 with an empty array when the player has no playthroughs' do
      get "/players/#{player.id}/playthroughs"
      expect(response).to have_http_status(:ok)
      expect(JSON.parse(response.body)).to eq([])
    end

    it 'returns playthroughs ordered most-recent first' do
      pt1 = create(:playthrough, player: player, score: 100)
      pt2 = create(:playthrough, player: player, score: 200)
      get "/players/#{player.id}/playthroughs"
      ids = JSON.parse(response.body).map { |p| p['id'] }
      expect(ids.first).to eq(pt2.id)
      expect(ids.last).to eq(pt1.id)
    end

    it 'returns objects with id, score, time_spent, started_at, and player_id fields' do
      create(:playthrough, player: player, score: 100)
      get "/players/#{player.id}/playthroughs"
      pt_json = JSON.parse(response.body).first
      expect(pt_json).to include('id', 'score', 'time_spent', 'started_at', 'player_id')
    end

    it 'returns 404 when the player does not exist' do
      get '/players/999999/playthroughs'
      expect(response).to have_http_status(:not_found)
    end
  end

  describe 'POST /players/:player_id/playthroughs' do
    it 'creates a playthrough and returns 201' do
      post "/players/#{player.id}/playthroughs", params: valid_params, as: :json
      expect(response).to have_http_status(:created)
      body = JSON.parse(response.body)
      expect(body['score']).to eq(500)
      expect(body['time_spent']).to eq(120)
      expect(body['player_id']).to eq(player.id)
    end

    it 'persists the playthrough to the database' do
      expect {
        post "/players/#{player.id}/playthroughs", params: valid_params, as: :json
      }.to change(Playthrough, :count).by(1)
    end

    it 'returns 404 when the player does not exist' do
      post '/players/999999/playthroughs', params: valid_params, as: :json
      expect(response).to have_http_status(:not_found)
    end

    it 'returns 422 when score is negative' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.ago.iso8601, score: -1, time_spent: 60 } },
           as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'returns 422 when time_spent is negative' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.ago.iso8601, score: 100, time_spent: -5 } },
           as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'returns 422 when started_at is more than 5 minutes in the future' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.from_now.iso8601, score: 100, time_spent: 60 } },
           as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'returns 422 when started_at is missing' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { score: 100, time_spent: 60 } }, as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'accepts a score of 0 and returns 201' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.ago.iso8601, score: 0, time_spent: 60 } },
           as: :json
      expect(response).to have_http_status(:created)
    end

    it 'accepts a time_spent of 0 and returns 201' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.ago.iso8601, score: 100, time_spent: 0 } },
           as: :json
      expect(response).to have_http_status(:created)
    end

    it 'returns 422 when score is missing' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.ago.iso8601, time_spent: 60 } },
           as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'returns 422 when time_spent is missing' do
      post "/players/#{player.id}/playthroughs",
           params: { playthrough: { started_at: 1.hour.ago.iso8601, score: 100 } },
           as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'returns 400 when the playthrough key is missing entirely' do
      post "/players/#{player.id}/playthroughs", params: {}, as: :json
      expect(response).to have_http_status(:bad_request)
    end

    context 'new_personal_best flag' do
      it 'is true when this is the first playthrough for the player' do
        post "/players/#{player.id}/playthroughs", params: valid_params, as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be true
        expect(body['personal_best_improvement']).to be_nil
      end

      it 'is true when the first improvement is positive (no prior best to beat)' do
        create(:playthrough, player: player, score: 400)
        post "/players/#{player.id}/playthroughs",
             params: { playthrough: { started_at: 1.hour.ago.iso8601, score: 500, time_spent: 60 } },
             as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be true
        expect(body['personal_best_improvement']).to eq(100)
      end

      it 'is false when there is no improvement over the previous checkpoint' do
        create(:playthrough, player: player, score: 500)
        post "/players/#{player.id}/playthroughs", params: valid_params, as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be false
        expect(body).not_to have_key('personal_best_improvement')
      end

      it 'is false when the score regresses from the previous checkpoint' do
        create(:playthrough, player: player, score: 800)
        post "/players/#{player.id}/playthroughs", params: valid_params, as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be false
        expect(body).not_to have_key('personal_best_improvement')
      end

      it 'is true when the current improvement beats the best ever improvement' do
        # 100 → 200: best ever improvement = 100. Post 500: improvement = 300 > 100 → true
        pt1 = create(:playthrough, player: player, score: 100)
        pt2 = create(:playthrough, player: player, score: 200)
        pt1.update_columns(created_at: 2.hours.ago)
        pt2.update_columns(created_at: 1.hour.ago)
        post "/players/#{player.id}/playthroughs",
             params: { playthrough: { started_at: 30.minutes.ago.iso8601, score: 500, time_spent: 60 } },
             as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be true
        expect(body['personal_best_improvement']).to eq(300)
      end

      it 'is false when the current improvement does not beat the best ever improvement' do
        # 100 → 900 → 200: best ever improvement = 800. Post 600: improvement = 400 < 800 → false
        pt1 = create(:playthrough, player: player, score: 100)
        pt2 = create(:playthrough, player: player, score: 900)
        pt3 = create(:playthrough, player: player, score: 200)
        pt1.update_columns(created_at: 3.hours.ago)
        pt2.update_columns(created_at: 2.hours.ago)
        pt3.update_columns(created_at: 1.hour.ago)
        post "/players/#{player.id}/playthroughs",
             params: { playthrough: { started_at: 30.minutes.ago.iso8601, score: 600, time_spent: 60 } },
             as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be false
        expect(body).not_to have_key('personal_best_improvement')
      end

      it 'is true when the improvement beats a previously negative best' do
        # 900 → 300: best ever improvement = -600. Post 500: improvement = 200 > -600 → true
        pt1 = create(:playthrough, player: player, score: 900)
        pt2 = create(:playthrough, player: player, score: 300)
        pt1.update_columns(created_at: 2.minutes.ago)
        post "/players/#{player.id}/playthroughs",
             params: { playthrough: { started_at: 1.minute.ago.iso8601, score: 500, time_spent: 60 } },
             as: :json
        body = JSON.parse(response.body)
        expect(body['new_personal_best']).to be true
        expect(body['personal_best_improvement']).to eq(200)
      end
    end
  end
end
