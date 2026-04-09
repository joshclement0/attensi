Rails.application.routes.draw do
  get '/health', to: 'health#index'

  resources :players, only: %i[index show create] do
    resources :playthroughs, only: %i[index create]
  end

  get  '/weekly_summary',        to: 'reports#weekly_summary'
  get  '/impact_report',         to: 'reports#impact_report'
  get  '/weekly_impact_report',  to: 'reports#weekly_impact_report'
end
