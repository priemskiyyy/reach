// React Native is not installed here; snippets read its platform name and app state.
declare module "react-native" {
  export const Platform: { OS: string };

  export type AppStateStatus =
    "active" | "background" | "inactive" | "unknown" | "extension";

  export const AppState: {
    currentState: string | null | undefined;
    isAvailable: boolean;
    addEventListener: (
      type: "change" | "focus" | "blur",
      listener: (state: AppStateStatus) => void,
    ) => { remove: () => void };
  };
}
