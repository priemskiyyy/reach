type Health = { status: "ready" | "degraded" };

export declare const client: {
  health: {
    get: (options: { signal: AbortSignal }) => Promise<Health>;
  };
  account: {
    health: (options: {
      account: string | null;
      signal: AbortSignal;
    }) => Promise<Health>;
  };
};
