import { isolate } from "src/utils/internal/reporting/isolate";
import { reportUnhandledError } from "src/utils/internal/reporting/reportUnhandledError";

// Each call is its own registration, so the same function can be registered twice.
type Registration = { listener: () => void };

export class Listeners {
  #registrations = new Set<Registration>();
  // Who the pass under way has not reached yet.
  #waiting: Registration[] = [];
  #report: (error: unknown) => void;

  constructor(report: (error: unknown) => void = reportUnhandledError) {
    this.#report = report;
  }

  size = () => this.#registrations.size;

  add = (listener: () => void) => {
    const registration: Registration = { listener };

    this.#registrations.add(registration);

    return () => {
      this.#registrations.delete(registration);
    };
  };

  // A nested pass starts over and reaches everyone after a newer change, so the outer one has nobody left.
  notify = () => {
    this.#waiting = [...this.#registrations];
    this.finish();
  };

  /** Reaches the rest of a pass under way, before the listener that is inside of it goes on. */
  finish = () => {
    let registration = this.#waiting.shift();

    while (registration !== undefined) {
      if (this.#registrations.has(registration)) {
        isolate(registration.listener, this.#report);
      }

      registration = this.#waiting.shift();
    }
  };

  clear = () => {
    this.#waiting = [];
    this.#registrations.clear();
  };
}
