require 'spec_helper'

ENV['RAILS_ENV'] = 'test'
require_relative '../config/environment'
require 'rspec/rails'
require 'database_cleaner/active_record'
require 'factory_bot_rails'
require 'shoulda/matchers'

ActiveRecord::Tasks::DatabaseTasks.create_current
ActiveRecord::MigrationContext.new(Rails.root.join('db/migrate').to_s).migrate
ActiveRecord::Migration.maintain_test_schema!

RSpec.configure do |config|
  config.fixture_paths = ["#{::Rails.root}/spec/fixtures"]
  config.use_transactional_fixtures = false
  config.infer_spec_type_from_file_location!
  config.filter_rails_from_backtrace!

  config.include FactoryBot::Syntax::Methods

  # RSpec request specs use www.example.com by default, which Rails 7
  # HostAuthorization blocks. Switch to localhost, which is always allowed.
  config.before(:each, type: :request) do
    host! 'localhost'
  end

  config.before(:suite) do
    DatabaseCleaner.strategy = :transaction
    DatabaseCleaner.allow_remote_database_url = true
    DatabaseCleaner.clean_with(:truncation)
  end

  config.around(:each) do |example|
    DatabaseCleaner.cleaning { example.run }
  end
end

Shoulda::Matchers.configure do |config|
  config.integrate do |with|
    with.test_framework :rspec
    with.library :rails
  end
end
