# Attensi Programming Assignment

## Create RESTful JSON-API, backed by a persistent SQL-database.
- Complete the assignment within the deadline.
- The expected time to complete is 2-4 hours, not including the dev environment setup.
- Ruby on Rails is the preferred stack, but you may also complete the assignment in JavaScript/TypeScript using an appropriate framework.

## Context
You've been assigned a greenfield project to create an API for game clients to start recording progress for players, and the first two domain models needed for the MVP are a record representing the player, and one for a playthrough, where clients can send events after a certain checkpoint in the game is reached.
We want to see how you would start laying the foundation of such a project and start making immediate use of the data collected to demonstrate impact.

## Specification
- Create an endpoint for creating a player with a name.
- Create an endpoint for creating a playthrough for a player with values: timestamp (started playing), score, and time spent.
- Create a “Weekly Summary” endpoint returning stats for a given week (weeks start on Monday):
  - Returns a list of players with associated total sums of scores and duration respectively.
  - The list should be sortable by score and duration.
-  Create an “Impact Report” API endpoint (improvement over time):
  - Impact Definition: The difference between the first and best recorded score for a player.
  - Returns a list of all players sorted in descending order by highest impact.

## Bonus tasks
- Unit tests for objects/classes if any.
- Integration tests for Service-objects if any.
- Integration tests for API endpoints.
- Do something fun!

## What we will ask in the review
- Quickly go through your code and your design decisions. You will be asked to present using your own computer, so let us know if you need any accomodations for that.
- What would you have added if you had more time to work on this?
- What was the most challenging part of the assignment?
- Did you make use of AI tools, if so in what way and for which kind of tasks?

### On the use of AI
We except many candidates to make use of AI and want to have this as a discussion point during the review we do together. You should own the end result, and be prepared to discuss trade-offs in what you are delivering. It’s also OK to not use AI for this, in which case you could discuss why didn’t feel that this was needed.