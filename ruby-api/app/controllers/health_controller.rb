class HealthController < ApplicationController
  def index
    render json: { status: 'ok', message: 'Hello from Ruby API' }
  end
end
