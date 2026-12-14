# Testing components

Render the component inside `ReachProvider` over a real Reach built on the mock network, and emit inside `act`.

```tsx
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import { ReachProvider, useNetwork } from "@priemskiyyy/reach-react";
import { act, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

const Status = () => <p>{useNetwork().connection.status}</p>;

test("the status follows the source", () => {
  const mock = createMockNetwork();
  const network = new Reach({ adapter: mock.adapter });

  const { unmount } = render(
    <ReachProvider network={network} start>
      <Status />
    </ReachProvider>,
  );

  act(() => {
    mock.emit({
      connection: { status: observed("disconnected", "native-path") },
    });
  });

  expect(screen.getByText("disconnected")).toBeDefined();

  unmount();
  network.dispose();
});
```

- Never mock the hooks: a mocked hook has no reasons, no `unknown` and no expiry.
- Dispose the Reach at the end of every test.
- See `@priemskiyyy/reach#test-network` for the mock endpoint and the test clock.
