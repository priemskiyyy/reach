import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative, resolve } from "node:path";
import { packages } from "./packages.mjs";

const OUTPUT = resolve(".artifacts/packages");
const ROOT_MANIFEST = JSON.parse(readFileSync("package.json", "utf8"));
const CONSUMER = join(OUTPUT, "consumer");

// The publish workflow uploads this directory and publishes these exact tarballs.
const RELEASE = resolve(".artifacts/release");

// The framework a binding reads, at the version the repository tests. Native
// SDKs and Query are still left out: only a binding needs its framework to load.
const FRAMEWORKS = ["react", "@types/react", "solid-js", "vue", "svelte"];

const BINDING_EXPORTS = [
  "ReachProvider",
  "useCondition",
  "useEndpoint",
  "useNetwork",
  "useReach",
];

// What each published entry exports at runtime, and nothing more. Svelte's
// entry is a source package that only a Svelte compiler loads, so it is
// checked by its types below.
const RUNTIME_EXPORTS = {
  "@priemskiyyy/reach": [
    "Reach",
    "ReachError",
    "UNKNOWN_NETWORK_STATE",
    "all",
    "any",
    "createCondition",
    "not",
  ],
  "@priemskiyyy/reach/mock": [
    "createMockEndpoint",
    "createMockNetwork",
    "createTestClock",
    "observed",
  ],
  "@priemskiyyy/reach/testing": ["testNetworkAdapter"],
  "@priemskiyyy/reach-browser": ["browser"],
  "@priemskiyyy/reach-netinfo": ["netInfo"],
  "@priemskiyyy/reach-expo-network": ["expoNetwork"],
  "@priemskiyyy/reach-http": ["http"],
  "@priemskiyyy/reach-react": BINDING_EXPORTS,
  "@priemskiyyy/reach-solid": BINDING_EXPORTS,
  "@priemskiyyy/reach-vue": BINDING_EXPORTS,
  "@priemskiyyy/reach-tanstack-query": ["toOnlineEventListener"],
};

const run = (command, args, cwd) => {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (error) {
    throw new Error(
      `${command} ${args.join(" ")} failed:\n${error.stdout}\n${error.stderr}`,
      { cause: error },
    );
  }
};

const SECOND_COMPILER = JSON.parse(
  readFileSync("tools/typescript-7/package.json", "utf8"),
);

// Whoever uses Reach may still have the last TypeScript 5 that it was built with, or already 7.
const COMPILERS = {
  "typescript-5": "5.8.3",
  "typescript-6": ROOT_MANIFEST.devDependencies.typescript,
  "typescript-7": SECOND_COMPILER.devDependencies.typescript,
};

// Most applications have it off, and it changes what a type accepts.
const EXACT = ["true", "false"];

// The application hands these over, so no bundle imports one.
const SDKS = [
  "react-native",
  "@react-native-community/netinfo",
  "expo-network",
  "@tanstack/query-core",
  "vitest",
];

const verifyContents = ({ name, exports }, tarball) => {
  const files = run("tar", ["tzf", tarball])
    .trim()
    .split("\n")
    .map((file) => file.replace("package/", ""));

  const entries = Object.values(exports).flatMap((target) =>
    Object.values(target).map((file) => file.replace("./", "")),
  );

  for (const required of ["README.md", "LICENSE", ...entries]) {
    assert(files.includes(required), `${name} ships no ${required}.`);
  }

  assert.deepEqual(
    files.filter((file) => /^src\/|\.(?:test|fixture|contracts)\./.test(file)),
    [],
    `${name} ships files that nobody needs.`,
  );
};

const verifyInstalled = ({ name }) => {
  const dist = join(CONSUMER, "node_modules", name, "dist");

  for (const file of readdirSync(dist, { recursive: true })) {
    if (!/\.(?:js|ts|svelte)$/.test(file)) {
      continue;
    }

    // A real import, not the word in a JSDoc example.
    const imports = Array.from(
      readFileSync(join(dist, file), "utf8").matchAll(
        /^(?!\s*\*)[^\n]*(?:from|import)\s*\(?"([^"]+)"/gm,
      ),
      ([, source]) => source,
    );

    for (const source of imports) {
      assert(!source.startsWith("src/"), `${name}: ${file} kept ${source}.`);
      assert(!SDKS.includes(source), `${name}: ${file} imports ${source}.`);
    }
  }

  assert.equal(
    readFileSync(join(dist, "index.js"), "utf8").startsWith('"use client";'),
    name === "@priemskiyyy/reach-react",
    `${name} has the wrong "use client" state.`,
  );

  // Exactly one copy of the core, however many packages build on it.
  assert(
    !existsSync(
      join(CONSUMER, "node_modules", name, "node_modules/@priemskiyyy/reach"),
    ),
    `${name} installed its own copy of the core.`,
  );
};

rmSync(OUTPUT, { recursive: true, force: true });
rmSync(RELEASE, { recursive: true, force: true });
mkdirSync(CONSUMER, { recursive: true });

const tarballs = packages.map(({ directory, manifest }) => {
  const { name } = manifest;

  run("pnpm", ["exec", "publint", "--strict", directory]);

  const destination = join(RELEASE, name);

  mkdirSync(destination, { recursive: true });
  run("pnpm", ["pack", "--pack-destination", destination], directory);

  const [file, ...others] = readdirSync(destination);

  assert.equal(others.length, 0, `${name} packs once.`);

  verifyContents(manifest, join(destination, file));

  const digest = createHash("sha256")
    .update(readFileSync(join(destination, file)))
    .digest("hex");

  writeFileSync(join(destination, "SHA256SUMS"), `${digest}  ${file}\n`);

  return { name, path: join(destination, file) };
});

// No native SDK or Query is installed: each package must stand on its own.
writeFileSync(
  join(CONSUMER, "package.json"),
  JSON.stringify(
    {
      name: "reach-packed-consumer",
      private: true,
      type: "module",
      dependencies: {
        ...Object.fromEntries(
          tarballs.map(({ name, path }) => [
            name,
            `file:${relative(CONSUMER, path)}`,
          ]),
        ),
        ...Object.fromEntries(
          FRAMEWORKS.map((name) => [name, ROOT_MANIFEST.devDependencies[name]]),
        ),
        ...Object.fromEntries(
          Object.entries(COMPILERS).map(([name, version]) => [
            name,
            `npm:typescript@${version}`,
          ]),
        ),
      },
    },
    null,
    2,
  ),
);

run(
  "npm",
  [
    "install",
    "--legacy-peer-deps",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    "--no-package-lock",
  ],
  CONSUMER,
);

for (const { manifest } of packages) {
  verifyInstalled(manifest);
}

// Every entry imports in Node without browser globals or native peers.
writeFileSync(
  join(CONSUMER, "imports.mjs"),
  `import assert from "node:assert/strict";

const expected = ${JSON.stringify(RUNTIME_EXPORTS, null, 2)};

assert.equal(typeof globalThis.window, "undefined");
assert.equal(typeof globalThis.document, "undefined");

for (const [name, exports] of Object.entries(expected)) {
  const module = await import(name);

  assert.deepEqual(Object.keys(module).sort(), [...exports].sort(), name);
}

const { Reach } = await import("@priemskiyyy/reach");
const { browser } = await import("@priemskiyyy/reach-browser");

const network = new Reach({ adapter: browser() });

assert.equal(network.state.get().connection.status, "unknown");
// Node has no window, so the browser source is unavailable, never a failure.
await network.start().ready;
assert.equal(
  network.state.get().evidence["connection.status"].reason,
  "source-unavailable",
);
network.dispose();
`,
);

run("node", ["imports.mjs"], CONSUMER);

// The declarations resolve through each package's exports, as a bundler's would.
writeFileSync(
  join(CONSUMER, "types.ts"),
  `import { all, Reach } from "@priemskiyyy/reach";
import type { NetworkState } from "@priemskiyyy/reach";
import { createMockNetwork } from "@priemskiyyy/reach/mock";
import { testNetworkAdapter } from "@priemskiyyy/reach/testing";
import { browser } from "@priemskiyyy/reach-browser";
import { expoNetwork } from "@priemskiyyy/reach-expo-network";
import { http } from "@priemskiyyy/reach-http";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import { useCondition, useEndpoint, useNetwork } from "@priemskiyyy/reach-react";
import type { ReachNetwork } from "@priemskiyyy/reach-react";
import type { ReachNetwork as SolidNetwork } from "@priemskiyyy/reach-solid";
import type { ReachNetwork as SvelteNetwork } from "@priemskiyyy/reach-svelte";
import type { ReachNetwork as VueNetwork } from "@priemskiyyy/reach-vue";
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";

const network = new Reach({
  adapter: createMockNetwork().adapter,
  endpoints: {
    api: http({ request: async () => ({ ready: true }), test: ({ ready }) => ready, staleAfter: 1_000 }),
  },
});

export const available = all(network.endpoint("api").available);
export const state: NetworkState = network.state.get();
export const provided: ReachNetwork = network;
export const providedToSolid: SolidNetwork = network;
export const providedToSvelte: SvelteNetwork = network;
export const providedToVue: VueNetwork = network;
export const listener = toOnlineEventListener(network.condition({ internet: "online" }));
export const adapters = [browser(), netInfo, expoNetwork, testNetworkAdapter];

export const useScreen = (): [boolean, string, "online" | "offline" | "unknown"] => [
  useCondition(available, ({ status }) => status === "met"),
  useEndpoint(network.endpoint("api")).status,
  useNetwork(network, ({ internet }) => internet.status, { isEqual: Object.is }),
];

// @ts-expect-error A consumer sees the same literal endpoint names.
network.endpoint("missing");
`,
);

writeFileSync(
  join(CONSUMER, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2022",
        lib: ["ES2022", "DOM"],
        module: "ESNext",
        moduleResolution: "Bundler",
        strict: true,
        skipLibCheck: false,
        noEmit: true,
        types: [],
      },
      include: ["types.ts"],
    },
    null,
    2,
  ),
);

for (const compiler of Object.keys(COMPILERS)) {
  for (const isExact of EXACT) {
    run(
      "node",
      [
        `node_modules/${compiler}/bin/tsc`,
        "-p",
        "tsconfig.json",
        "--exactOptionalPropertyTypes",
        isExact,
      ],
      CONSUMER,
    );
  }
}

console.log(
  `Packed ${tarballs.length} packages, imported ${Object.keys(RUNTIME_EXPORTS).length} entries without native peers, and typechecked a consumer on TypeScript 5, 6 and 7, with exactOptionalPropertyTypes on and off. Release artifacts are in .artifacts/release.`,
);
