# Do the skills help?

`run.mjs` gives an agent that has never seen this repository a small app and one ticket, with the skills of the packages or without them. Tests that the agent does not see grade the work. `pnpm test:evals` proves that the ticket can be solved and that the app does not solve it by itself. The runs with agents are made by hand.

## What came out

One round with a small model on 2026-12-26, two runs with the skills and two without.

| Ticket  | About                                                             | With the skills | Without them    |
| ------- | ----------------------------------------------------------------- | --------------- | --------------- |
| `notes` | a sync in the browser that sends on its own, and an honest banner | 12 of 12, twice | 12 of 12, twice |

- The ticket shows no difference. The types and the READMEs of the two packages were enough, also for its trap: a browser never says that the internet works, so whoever waits for `{ internet: "online" }` sends nothing.
- It proves nothing about the skills, neither for nor against them. A ticket that does has to go wrong without them first.
- The runs are not clean. The agents were started from a session inside this repository, and one of them said that its `AGENTS.md` was in its context. That file says "a browser hint is never internet", which gives the trap away. Start the next round on another machine.
