class PlayersController < ApplicationController
  # GET /players
  def index
    players = Player.all.order(created_at: :desc)
    render json: players
  end

  # GET /players/:id
  def show
    player = Player.find(params[:id])
    render json: player
  rescue ActiveRecord::RecordNotFound, ActiveRecord::StatementInvalid
    render json: { error: 'Player not found' }, status: :not_found
  end

  # POST /players
  def create
    player = Player.new(player_params)
    if player.save
      render json: player, status: :created
    else
      render json: { errors: player.errors.full_messages }, status: :unprocessable_entity
    end
  end

  private

  def player_params
    params.require(:player).permit(:name)
  end
end
