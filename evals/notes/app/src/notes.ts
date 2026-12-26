export type Note = { id: string; text: string };

/** The notes that the server does not have yet. */
export type Outbox = {
  list: () => Note[];
  /** Calls back after a note was written. Returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void;
  /** Takes a note out once the server has it. */
  remove: (id: string) => void;
};

export const createOutbox = (): Outbox & { write: (note: Note) => void } => {
  const notes = new Map<string, Note>();
  const listeners = new Set<() => void>();

  return {
    list: () => [...notes.values()],
    subscribe: (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    remove: (id) => {
      notes.delete(id);
    },
    write: (note) => {
      notes.set(note.id, note);

      for (const listener of [...listeners]) {
        listener();
      }
    },
  };
};
