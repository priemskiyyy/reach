---
name: http-endpoint
description: "Use when checking your own API over HTTP with
  @priemskiyyy/reach-http: calling your API client or fetch for a health
  check, deciding what counts as healthy, treating error statuses and captive
  portals as failures, passing the abort signal on, checking an API that
  needs the signed-in account, and serving a health route that caches and
  service workers cannot answer. Not for when checks run or what their
  results mean (endpoint-checks)."
metadata:
  purpose: "Teach agents to build an http() endpoint whose request rejects on every answer that is not healthy, passes the signal on, keeps preparation out of the request, and whose test is a pure, typed reading of parsed data."
  type: core
  library: "@priemskiyyy/reach-http"
  library_version: "0.1.0"
sources:
  - src/http.ts
  - src/types/HttpEndpointOptions.ts
  - src/utils/sendRequest.ts
  - priemskiyyy/reach:docs/http.md
  - priemskiyyy/reach:docs/troubleshooting.md
requires:
  - "@priemskiyyy/reach#endpoint-checks"
---

# HTTP endpoints

Read `@priemskiyyy/reach#endpoint-checks` first: it covers when a check runs, how long its result counts and what a rejection of `check()` means. `http()` builds the endpoint definition. Your client keeps the address, authentication, headers, caching and parsing. Reach owns when the check runs, its deadline and what its answer means.

## Rules

- Make `request` reject on every answer that is not healthy: error statuses, redirects and bodies of the wrong shape (see Reject on every unhealthy answer with plain `fetch`).
- Pass the check's `signal` to every request you make (see Pass the signal on).
- Keep `test` a pure Boolean reading of the parsed answer, or leave it out when any answer means healthy (see Setup).
- Keep sign-in and tokens out of `request`, and give an endpoint that needs the signed-in user a `scope` (see Keep preparation out of the request).
- Serve the health route with `no-store`, outside the service worker (see Serve a health route nobody caches).

## Setup

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

export const network = new Reach({
  adapter: browser(),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      test: ({ status }) => status === "ready",
      staleAfter: 30_000,
      timeout: 3_000,
    }),
  },
});
```

- `http()` takes every endpoint option except `check`. It adds `request` and an optional `test`. `staleAfter` is required. `timeout`, `scope` and `monitoring` work as in endpoint-checks.
- `test` is typed by what `request` resolves with. Reading a field the answer does not have fails to compile, and so does returning anything but a Boolean or a promise of one.
- Nothing is sent until a check is demanded.

## What each answer means

| `request` and `test` do                         | The check                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| resolve, and `test` answers `true` or is absent | `pass`, response `received`                                         |
| resolve, and `test` answers `false`             | `fail`, response `received`, reason `test-failed`                   |
| `request` throws or rejects                     | `fail`, response `unknown`, reason `request-failed`                 |
| outlive `timeout`, the test included            | `fail`, reason `timeout`, and `signal` aborts                       |
| `test` throws                                   | `check()` rejects with `PROBE_ERROR`, and the previous result stays |
| a connection or scope change arrives first      | superseded: nothing is committed, and `signal` aborts               |

- A request that resolves after its signal aborted is never tested, and counts as `request-failed`.
- Endpoint state keeps the verdict, never the data. Read the health answer from your own client if a screen needs it.

## Core Patterns

### Reject on every unhealthy answer with plain `fetch`

Use this when the check calls `fetch` instead of an API client that already rejects on errors.

```ts
import type { ProbeContext } from "@priemskiyyy/reach";

type Health = { status: "ready" | "degraded" };

const isHealth = (body: unknown): body is Health =>
  typeof body === "object" &&
  body !== null &&
  "status" in body &&
  (body.status === "ready" || body.status === "degraded");

export const readHealth = async ({ signal }: ProbeContext): Promise<Health> => {
  const response = await fetch("https://api.example.com/health/ready", {
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });

  if (!response.ok) {
    throw new Error(`The health endpoint answered ${response.status}.`);
  }

  const body: unknown = await response.json();

  if (!isHealth(body)) {
    throw new Error("The health endpoint answered something else.");
  }

  return body;
};
```

- Pass it as `http({ request: readHealth, test: ({ status }) => status === "ready", staleAfter: 30_000 })`.
- `fetch` resolves on a 500 or a 404, so the request is where an error status becomes a rejection.
- Parse the body at this boundary too, with your schema library if you have one.
- An API client that already rejects on error statuses and parses needs none of this.

### Pass the signal on

Use this when the request takes several steps or goes through your own client.

```ts
import type { ProbeContext } from "@priemskiyyy/reach";

export const readStatus = async ({ signal }: ProbeContext) => {
  const session = await fetch("https://api.example.com/session", { signal });

  if (!session.ok) {
    throw new Error(`The session endpoint answered ${session.status}.`);
  }

  signal.throwIfAborted();

  const health = await fetch("https://api.example.com/health", { signal });

  if (!health.ok) {
    throw new Error(`The health endpoint answered ${health.status}.`);
  }

  return health.status;
};
```

- `request({ signal, scope })` receives the check's context.
- `signal` aborts at the deadline, when a network or scope change supersedes the check, and on disposal.
- Hand it to every request you make. Between the steps of a request in several steps, check it with `signal.throwIfAborted()`.
- A request that keeps running after abort still times out at its deadline, but it holds one of `maxOutstandingChecks` until it settles.

### Keep preparation out of the request

Use this when the check needs the signed-in user or a token.

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";
import { account } from "src/session";

export const network = new Reach({
  adapter: browser(),
  endpoints: {
    account: http({
      request: ({ signal, scope }) =>
        client.account.health({ account: scope, signal }),
      test: ({ status }) => status !== "degraded",
      staleAfter: 60_000,
      scope: account,
    }),
  },
});
```

- Anything `request` throws is a failed endpoint, because nothing tells a preparation error from a network error.
- Missing sign-in or a missing token is not an unhealthy service. Give the endpoint a `scope` that is `null` while it is missing.
- Its checks are then refused with `SCOPE_UNAVAILABLE`, and it stays `unknown` with `scope-unavailable` instead of failing.
- A new key discards the old account's result.

### Serve a health route nobody caches

Use this when you own the route the check calls.

```ts
export const handleHealth = () =>
  new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
```

- Answer with a small, agreed status nobody caches, such as `204` or `{ "status": "ready" }` with `Cache-Control: no-store`.
- Exclude the route from your service worker. A service worker can answer for your server, and `no-store` does not stop it.
- A captive portal answers with its sign-in page or a redirect. Fail on it with `redirect: "error"` or a parse that rejects HTML, and the check fails as `request-failed`; Reach never calls it a captive portal.
- CORS or a content security policy that blocks the request fails it the same way, which says nothing about your server. One endpoint covers one service, and Reach adds nothing to your request: no nonce, no query string, no header.

## Common Mistakes

### CRITICAL: A request that resolves on an error status

Wrong:

```ts
import { http } from "@priemskiyyy/reach-http";

export const api = http({
  request: ({ signal }) => fetch("https://api.example.com/health", { signal }),
  staleAfter: 30_000,
});
```

Correct:

```ts
import { http } from "@priemskiyyy/reach-http";

export const api = http({
  request: async ({ signal }) => {
    const response = await fetch("https://api.example.com/health", {
      signal,
      cache: "no-store",
      redirect: "error",
    });

    if (!response.ok) {
      throw new Error(`The health endpoint answered ${response.status}.`);
    }

    return response.status;
  },
  test: (status) => status === 204,
  staleAfter: 30_000,
});
```

Without a test any answer passes, and `fetch` answers a 503, a captive portal's page and a cached response alike. The endpoint shows `available` while the service is down. Source: src/http.ts, docs/http.md#with-fetch.

### HIGH: Dropping the signal

Wrong:

```ts
import { http } from "@priemskiyyy/reach-http";

export const api = http({
  request: async () => {
    const response = await fetch("https://api.example.com/health", {
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`The health endpoint answered ${response.status}.`);
    }

    return response.status;
  },
  staleAfter: 30_000,
});
```

Correct:

```ts
import { http } from "@priemskiyyy/reach-http";

export const api = http({
  request: async ({ signal }) => {
    const response = await fetch("https://api.example.com/health", {
      signal,
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error(`The health endpoint answered ${response.status}.`);
    }

    return response.status;
  },
  staleAfter: 30_000,
});
```

A request that ignores the check's signal keeps every abandoned check running. Enough of them exhaust `maxOutstandingChecks`, and the next `check()` rejects with `CAPACITY_EXHAUSTED`; `diagnostics.get().checks.detached` counts them. Source: docs/troubleshooting.md#why-did-capacity-become-exhausted-after-ignored-aborts.

### HIGH: A test that throws

Wrong:

```ts
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

export const api = http({
  request: ({ signal }) => client.health.get({ signal }),
  test: (health) => {
    if (health.status === "degraded") {
      throw new Error("degraded");
    }

    return true;
  },
  staleAfter: 30_000,
});
```

Correct:

```ts
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

export const api = http({
  request: ({ signal }) => client.health.get({ signal }),
  test: ({ status }) => status === "ready",
  staleAfter: 30_000,
});
```

A throwing test is the check's own bug: `check()` rejects with `PROBE_ERROR` and the previous result stays, so the endpoint never becomes unavailable. Validate the shape in `request`, where a failure is `request-failed`, and keep the test a pure Boolean reading. Source: src/http.ts.

### HIGH: Fetching a token or account inside the request

Wrong:

```ts
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

declare const refreshSession: () => Promise<{ account: string }>;

export const accountApi = http({
  request: async ({ signal }) => {
    const { account } = await refreshSession();

    return client.account.health({ account, signal });
  },
  staleAfter: 60_000,
});
```

Correct:

```ts
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";
import { account } from "src/session";

export const accountApi = http({
  request: ({ signal, scope }) =>
    client.account.health({ account: scope, signal }),
  staleAfter: 60_000,
  scope: account,
});
```

A token refresh or a missing session that throws inside `request` marks your API unavailable, and a token that resolves after a long refresh eats the check's deadline. Resolve sign-in outside the endpoint and pass the account as `scope`; read the token in your client's own request pipeline. Source: docs/http.md#the-request.

### MEDIUM: Catching the failure inside the request

`request: (context) => client.health.get(context).catch(() => ({ status: "degraded" as const }))` turns a refused connection into a received answer. The check fails as `test-failed` with response `received`, which claims the server answered. Let the request reject. Source: src/utils/sendRequest.ts.

### MEDIUM: A health route a cache or service worker answers

A cached or service-worker response passes while the server is down. Use `no-store` on the route and on the request, and exclude the route from the service worker. Source: docs/http.md#the-health-endpoint.

## Completion

- Read every `http({` call. Each `request` rejects on error statuses, redirects and bodies of the wrong shape, and passes `signal` to the client. If one resolves on a bad answer, make it throw as in Reject on every unhealthy answer with plain `fetch`.
- Each `test` is a pure Boolean reading of the parsed answer, or absent when any answer means healthy. If one throws, move the validation into `request`.
- Each endpoint that needs a signed-in user has a `scope` that is `null` while signed out. If one reads the session inside `request`, move it to `scope`.
- Request the health route twice through the app with the server stopped. Neither answer passes. If one does, a cache or the service worker answered: set `no-store` and exclude the route.
