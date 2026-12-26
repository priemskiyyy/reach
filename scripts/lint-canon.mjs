import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import { workspace } from "./packages.mjs";

// Canon is a private package, so its rules come from a checkout of the owner: ASSAY_CANON=~/canon pnpm lint:canon

const checkout = process.env.ASSAY_CANON;

if (checkout === undefined) {
  console.error(
    "Set ASSAY_CANON to a built checkout of priemskiyyy/canon, for example ASSAY_CANON=~/canon pnpm lint:canon",
  );
  process.exit(1);
}

const entry = path.join(checkout, "packages/eslint-config/dist/configs.js");

if (!existsSync(entry)) {
  console.error(`${entry} does not exist. Build Canon first: pnpm build`);
  process.exit(1);
}

const { base, formatting, library, node, typeChecked, typescript } =
  await import(pathToFileURL(entry).href);

const sources = ["packages/**/src/**/*.{ts,tsx}"];

const eslint = new ESLint({
  cwd: workspace,
  fix: process.argv.includes("--fix"),
  overrideConfigFile: true,
  overrideConfig: [
    {
      ignores: [
        "**/dist/**",
        "**/node_modules/**",
        "**/.svelte-kit/**",
        ".artifacts/**",
        "docs/.vitepress/**",
        "scripts/snippets.*",
        "scripts/snippets.app/**",
        // Wrong on purpose.
        "**/*.contracts.{ts,tsx}",
      ],
    },
    ...base,
    ...typescript(),
    ...typeChecked({ tsconfigRootDir: workspace, files: sources }),
    ...library({
      files: sources,
      entryPoints: [
        "packages/*/src/index.ts",
        "packages/adapters/*/src/index.ts",
        "packages/core/src/{mock,testing}.ts",
      ],
    }),
    ...node({ files: ["{scripts,evals}/**/*.mjs", "*.config.js"] }),
    formatting,
    {
      // The ESLint of the repository owns these comments: AGENTS.md names each of them, and Canon has other rules for the same places.
      linterOptions: { reportUnusedDisableDirectives: "off" },
      rules: { "@eslint-community/eslint-comments/require-description": "off" },
    },
    {
      // They print what they found.
      files: ["{scripts,evals}/**/*.mjs", "examples/server/src/main.ts"],
      rules: { "no-console": "off" },
    },
    {
      rules: {
        // A union ends in assertUnreachable, where the last member is known already, and a listener can change what TypeScript still believes to know.
        "@typescript-eslint/no-unnecessary-condition": "off",
        // The parts of the public API say what they return, or the packed types follow the code.
        "canon/no-unnecessary-type-annotations": "off",
        // The names were there before Canon, and `released` or `expired` read well without a prefix.
        "@typescript-eslint/naming-convention": "off",
      },
    },
    {
      // A rejection that nobody can act on is observed, so that it is not an unhandled one. Each place says why.
      files: [
        "packages/core/src/utils/internal/common/createDeferred.ts",
        "packages/core/src/utils/internal/endpoints/EndpointRegistry.ts",
        "examples/expo/index.tsx",
        "examples/server/src/main.ts",
        "examples/shared/darkroom/runtime/createDarkroomRuntime.ts",
      ],
      rules: { "canon/no-swallowed-errors": "off" },
    },
    {
      // Both hand on a rejection that somebody else made, as it is.
      files: [
        "packages/core/src/utils/internal/common/waitWithSignal.ts",
        "packages/core/src/mock/createMockEndpoint.ts",
      ],
      rules: { "@typescript-eslint/prefer-promise-reject-errors": "off" },
    },
    {
      // Private helpers with one caller each, which names what it passes.
      files: [
        "packages/core/src/utils/internal/endpoints/{projectEndpointState,resolveEndpoint}.ts",
        "packages/core/src/testing/testNetworkAdapter.ts",
        "packages/adapters/browser/src/utils/getBrowserCapabilities.ts",
        "packages/adapters/expo-network/src/utils/readExpoPath.ts",
      ],
      rules: { "canon/no-boolean-parameters": "off" },
    },
    {
      // What is left over is one answer on purpose: unknown stays unknown, and a runtime that is neither starting nor running has no session.
      files: [
        "packages/core/src/utils/internal/conditions/evaluateAvailability.ts",
        "packages/core/src/utils/internal/endpoints/EndpointMonitor.ts",
        "packages/core/src/utils/internal/runtime/NetworkRuntime.ts",
        "packages/core/src/utils/not.ts",
        "packages/adapters/expo-network/src/utils/readExpoStatus.ts",
      ],
      rules: { "canon/no-partial-union-checks": "off" },
    },
    {
      // It answers with a promise only for its callers. Nothing before it can throw, since the facts are already there.
      files: ["packages/core/src/utils/internal/runtime/NetworkRuntime.ts"],
      rules: { "canon/no-promise-resolve-call": "off" },
    },
    {
      // Every contract is a promise to its caller, also the two that need no wait.
      files: ["packages/core/src/testing/testNetworkAdapter.ts"],
      rules: { "@typescript-eslint/require-await": "off" },
    },
    {
      files: ["**/*.test.{ts,tsx}", "**/*.fixture.ts"],
      rules: {
        // Vitest types its matchers, such as `expect.any(Number)`, as any, and a script is read back from JSON.
        "@typescript-eslint/no-unsafe-assignment": "off",
        "@typescript-eslint/no-unsafe-argument": "off",
        // What answers later is played by what answers at once, and a check that is started and left is what many of them are about.
        "@typescript-eslint/require-await": "off",
        "@typescript-eslint/no-misused-promises": "off",
        "@typescript-eslint/no-floating-promises": "off",
        "@typescript-eslint/unbound-method": "off",
        "@typescript-eslint/no-base-to-string": "off",
        // They sort lists of their own, and swallow what is not under test.
        "canon/no-array-mutation": "off",
        "canon/no-swallowed-errors": "off",
        "canon/no-boolean-parameters": "off",
        // The fuzz prints the script that failed.
        "no-console": "off",
      },
    },
  ],
});

const results = await eslint.lintFiles(["."]);

await ESLint.outputFixes(results);

const { format } = await eslint.loadFormatter("stylish");
const output = await format(results);

if (output !== "") {
  console.log(output);
}

if (
  results.some(
    ({ errorCount, warningCount }) => errorCount > 0 || warningCount > 0,
  )
) {
  process.exit(1);
}

console.log(`${results.length} files follow Canon.`);
