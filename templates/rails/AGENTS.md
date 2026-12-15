# AGENTS.md

Ruby on Rails application. Example names and paths below (e.g.
`Orders::Create`, `spec/models/order_spec.rb`, `AddXToY`) are placeholders;
replace them with your project's own.

Last verified: 2026-12-15 (stack versions and commands).

## Stack

- Ruby 3.4, Rails 8.1.
- Dependency manager: Bundler. Lint: RuboCop via `bin/rubocop`. Tests: RSpec.

## Project Structure

- `app/` — MVC code: `models/`, `controllers/`, `views/`, `jobs/`, `services/`.
- `config/` — routes, environments, `credentials`; `db/` — schema + migrations.
- `spec/` — RSpec tests mirroring `app/`; `Gemfile` — dependencies.

## Setup

```bash
bundle install               # install gems
bin/rails db:setup           # create + migrate + seed the dev DB
```

Secrets live in encrypted credentials: get `config/master.key` (or
`RAILS_MASTER_KEY`) from your team's secret store, then run
`bin/rails credentials:edit` to add or change keys.

## Commands

```bash
bin/rails server                       # dev server (http://localhost:3000)
bundle exec rspec                      # run all specs
bundle exec rspec spec/models/order_spec.rb   # one spec file
bin/rails db:migrate                   # apply migrations
bin/rails g migration AddXToY x:string # generate a migration
bin/rubocop -a                         # lint + safe autocorrect
```

## Code style

- Follow RuboCop; run `bin/rubocop -a` (safe autocorrect only) before committing.
- Keep controllers skinny; push logic into models, service objects, or jobs.
- Use strong parameters; never pass raw `params` to `update`/`create`.

Example — a service object with strong params in the controller:

```ruby
class OrdersController < ApplicationController
  def create
    order = Orders::Create.call(order_params)
    render json: order, status: :created
  end

  private

  def order_params
    params.require(:order).permit(:sku, :qty)
  end
end
```

## Testing

- Specs live under `spec/`, mirroring `app/`.
- A change is done when `bin/rubocop` and `bundle exec rspec` pass.
- Add a failing spec first, then make it pass (TDD).

## Git & PRs

1. Branch from `main`: `git switch -c feat/<short-name>`.
2. Conventional Commits (`feat:`, `fix:`, `chore:`).
3. Before pushing: `bin/rubocop && bundle exec rspec`.
4. PR: one-line summary + the test command you ran + any new migrations.

## Boundaries

- Always: edit `app/**`, keep secrets in encrypted credentials, and run
  `bin/rubocop` plus `bundle exec rspec` before pushing.
- Always: generate a new migration for schema changes and re-run `db:migrate`.
- Always: use strong parameters and parameterized queries (`where(id: id)`).
- Ask first: before changing the `Gemfile`, initializers, or routes that
  affect auth or external integrations.
- Ask first: before running `bin/rubocop -A` (unsafe autocorrect can change
  behavior).
- Never: edit an already-applied migration — add a new one instead.
- Never: skip strong parameters or interpolate user input into SQL.
- Never commit secrets or `config/master.key`; add keys with
  `bin/rails credentials:edit`.

## More

Optional examples — link only docs that exist in your repo:

- Domain/service layout: `docs/architecture.md`.
