FROM ruby:3.3-slim

RUN apt-get update -qq && apt-get install -y \
  build-essential \
  libpq-dev \
  libyaml-dev \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY Gemfile ./
COPY bin/ bin/
RUN bundle install && find bin -type f -exec sed -i 's/\r$//' {} \; && chmod +x bin/*

COPY . .

RUN mkdir -p log tmp/pids tmp/cache

EXPOSE 3001

CMD ["bundle", "exec", "rails", "server", "-b", "0.0.0.0", "-p", "3001"]
