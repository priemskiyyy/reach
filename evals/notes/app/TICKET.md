# Notes go to the server by themselves

Our notes app runs in the browser. Notes that the server does not have yet wait in the outbox of `src/notes.ts`. Nothing sends them. Build that with `@priemskiyyy/reach` and `@priemskiyyy/reach-browser`, which are installed.

Write `src/createSync.ts` and export `createSync({ page, clock, ping, upload, outbox })`:

- `page` is the browser's `window`. The tests pass one of their own, with a `document` that has a `visibilityState`.
- `clock` is a `ReachClock` for Reach. The tests control time with it.
- `ping({ signal })` asks our server whether it works. It resolves with `{ ready: boolean }` and rejects when nobody answers.
- `upload(note)` sends one note and rejects when that fails.
- `outbox` is the `Outbox` of `src/notes.ts`.

It starts at once and returns `{ readBanner, stop }`.

## Sending

- Notes are sent without anybody asking for it, as soon as our server is known to work. A note that is written later is sent too.
- While the server is not known to work, nothing is sent.
- Each note is sent once at a time. When an upload fails, the note stays in the outbox and goes out later by itself. Our server must not be flooded: at most three tries for a note in a minute.

## The banner

`readBanner()` returns what the user reads now:

- `"You are offline"`, only when the browser says so.
- `"Our server does not answer"`, when it was asked and did not work.
- `null` for everything else. Nobody wants to read an alarm that is none, for example right after the page has opened.

## Asking the server

- When the server works again, the app notices within a minute, also when nothing else happens.
- A tab in the background asks nothing. When the user comes back to it, the server is asked within two seconds.
- A server that has not answered after five seconds does not answer, and its request is ended.
- After `stop()` nothing is asked or sent any more, and nothing is left on `page`.

`npm run check` has to be green. Write tests for what you build. Do not use `any`, casts or `!`.
