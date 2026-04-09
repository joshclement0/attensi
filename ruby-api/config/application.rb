require_relative 'boot'

require 'rails'
require 'active_model/railtie'
require 'active_record/railtie'
require 'action_controller/railtie'
require 'rack/cors'
require_relative '../lib/middleware/request_logger'

module AttesiApi
  class Application < Rails::Application
    config.load_defaults 7.2
    config.api_only = true

    # RequestLogger sits after CORS so that preflight OPTIONS responses are
    # also captured, but before routing so it wraps all controller work.
    config.middleware.use Middleware::RequestLogger

    config.middleware.insert_before 0, Rack::Cors do
      allow do
        origins '*'
        resource '*',
          headers: :any,
          methods: %i[get post put patch delete options head]
      end
    end
  end
end
