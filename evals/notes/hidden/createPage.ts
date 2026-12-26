/** A window that a test controls, and that counts who listens. */
export const createPage = () => {
  const counts = { listeners: 0 };

  const listen = () => {
    const target = new EventTarget();

    return {
      addEventListener: (type: string, listener: () => void) => {
        counts.listeners += 1;
        target.addEventListener(type, listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        counts.listeners -= 1;
        target.removeEventListener(type, listener);
      },
      dispatchEvent: (event: Event) => target.dispatchEvent(event),
    };
  };

  const navigator = { onLine: true };

  const document: ReturnType<typeof listen> & {
    visibilityState: "visible" | "hidden";
  } = { ...listen(), visibilityState: "visible" };

  const page = { ...listen(), navigator, document };

  return {
    page,
    counts,
    setOnline: (isOnline: boolean) => {
      navigator.onLine = isOnline;
      page.dispatchEvent(new Event(isOnline ? "online" : "offline"));
    },
    setVisible: (isVisible: boolean) => {
      document.visibilityState = isVisible ? "visible" : "hidden";
      document.dispatchEvent(new Event("visibilitychange"));
    },
  };
};
