require 'rails_helper'

RSpec.describe 'Health API', type: :request do
  describe 'GET /health' do
    it 'returns 200' do
      get '/health'
      expect(response).to have_http_status(:ok)
    end

    it 'returns status ok' do
      get '/health'
      expect(JSON.parse(response.body)['status']).to eq('ok')
    end

    it 'returns a message field' do
      get '/health'
      expect(JSON.parse(response.body)['message']).to be_present
    end
  end
end
