require 'rails_helper'

RSpec.describe 'Players API', type: :request do
  describe 'GET /players' do
    it 'returns 200 with an empty array when no players exist' do
      get '/players'
      expect(response).to have_http_status(:ok)
      expect(JSON.parse(response.body)).to eq([])
    end

    it 'returns all players ordered most-recent first' do
      p1 = create(:player, name: 'Alpha')
      p2 = create(:player, name: 'Beta')
      get '/players'
      ids = JSON.parse(response.body).map { |p| p['id'] }
      expect(ids.first).to eq(p2.id)
      expect(ids.last).to eq(p1.id)
    end

    it 'returns objects with id, name, and created_at fields' do
      create(:player, name: 'Alpha')
      get '/players'
      player_json = JSON.parse(response.body).first
      expect(player_json).to include('id', 'name', 'created_at')
    end
  end

  describe 'GET /players/:id' do
    it 'returns 200 with the player JSON' do
      player = create(:player, name: 'Alice')
      get "/players/#{player.id}"
      expect(response).to have_http_status(:ok)
      body = JSON.parse(response.body)
      expect(body['id']).to eq(player.id)
      expect(body['name']).to eq('Alice')
    end

    it 'returns id, name, and created_at fields' do
      player = create(:player, name: 'Alice')
      get "/players/#{player.id}"
      body = JSON.parse(response.body)
      expect(body).to include('id', 'name', 'created_at')
    end

    it 'returns 404 with an error message for an unknown id' do
      get '/players/999999'
      expect(response).to have_http_status(:not_found)
      expect(JSON.parse(response.body)['error']).to eq('Player not found')
    end
  end

  describe 'POST /players' do
    it 'creates a player and returns 201' do
      post '/players', params: { player: { name: 'Charlie' } }, as: :json
      expect(response).to have_http_status(:created)
      body = JSON.parse(response.body)
      expect(body['name']).to eq('Charlie')
      expect(body['id']).to be_a(Integer)
    end

    it 'persists the player to the database' do
      expect {
        post '/players', params: { player: { name: 'Dave' } }, as: :json
      }.to change(Player, :count).by(1)
    end

    it 'returns 422 when name is blank' do
      post '/players', params: { player: { name: '' } }, as: :json
      expect(response).to have_http_status(:unprocessable_entity)
      expect(JSON.parse(response.body)['errors']).to be_present
    end

    it 'returns 422 when name exceeds 255 characters' do
      post '/players', params: { player: { name: 'x' * 256 } }, as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'returns 422 when the player key is missing entirely' do
      post '/players', params: {}, as: :json
      expect(response).to have_http_status(:bad_request)
    end
  end
end
