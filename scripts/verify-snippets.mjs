import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";

// Compiles every `ts` and `tsx` fence in the READMEs, the docs and the skills
// against the built packages, so an example cannot drift from the API it
// shows. `intent maintainer validate` cannot do this for the skills: it
// compiles each package's `src` without the `src/*` paths, so every export it
// sees is `any`.
//
// - A fence that cannot be a module, such as bare JSX, is marked
//   `<!-- snippet: fragment -->` on the line before and checked as an
//   expression.
// - The fence properties are Intent's: `no-check` skips a fence, and
//   `expect-error` or `expect-error=TS2339` requires it to fail with those
//   codes. A fence Intent misjudges because of that `any` keeps `no-check` and
//   is marked `<!-- snippet: check -->` on the line before, which checks it
//   here.
// - The READMEs and docs compile as one program, with the names they use
//   without declaring them in `snippets.ambient.d.ts`.
// - Each skill page compiles as a program of its own, because a page is one
//   application: a fence whose first line is `// src/network.ts` is that
//   module for the page's other fences, the first time the page names it. The
//   modules a page imports without showing them are declared in
//   `snippets.app/`.

const OUTPUT = ".artifacts/snippets";
const FRAGMENT = "<!-- snippet: fragment -->";
const CHECK = "<!-- snippet: check -->";
const EXPECT_ERROR = /^expect-error(?:="?(TS\d+(?:,TS\d+)*)"?)?$/;
const MODULE_HEADER = /^\/\/ (src\/[\w/.-]+\.tsx?)$/;

// Each published entry resolves to its built declarations, as a consumer's would.
const ENTRIES = {
  "@priemskiyyy/reach": "packages/core/dist/index.d.ts",
  "@priemskiyyy/reach/mock": "packages/core/dist/mock.d.ts",
  "@priemskiyyy/reach/testing": "packages/core/dist/testing.d.ts",
  "@priemskiyyy/reach-browser": "packages/adapters/browser/dist/index.d.ts",
  "@priemskiyyy/reach-netinfo": "packages/adapters/netinfo/dist/index.d.ts",
  "@priemskiyyy/reach-expo-network":
    "packages/adapters/expo-network/dist/index.d.ts",
  "@priemskiyyy/reach-http": "packages/adapters/http/dist/index.d.ts",
  "@priemskiyyy/reach-react": "packages/react/dist/index.d.ts",
  "@priemskiyyy/reach-solid": "packages/solid/dist/index.d.ts",
  "@priemskiyyy/reach-vue": "packages/vue/dist/index.d.ts",
  "@priemskiyyy/reach-svelte": "packages/svelte/dist/index.d.ts",
  "@priemskiyyy/reach-tanstack-query":
    "packages/tanstack-query/dist/index.d.ts",
};

const listMarkdown = (directory) =>
  existsSync(directory)
    ? readdirSync(directory)
        .filter((name) => name.endsWith(".md"))
        .map((name) => join(directory, name))
    : [];

const listReadmes = (directory) =>
  readdirSync(directory)
    .map((name) => join(directory, name, "README.md"))
    .filter((file) => existsSync(file));

const listSkills = (directory) =>
  readdirSync(directory).flatMap((name) => {
    const skills = join(directory, name, "skills");

    if (!existsSync(skills)) {
      return [];
    }

    return readdirSync(skills, { recursive: true })
      .filter((file) => file.endsWith(".md"))
      .map((file) => join(skills, file));
  });

const files = [
  "README.md",
  ...listMarkdown("docs"),
  ...listReadmes("packages"),
  ...listReadmes("packages/adapters"),
].filter((file) => existsSync(file));

const skillFiles = [
  ...listSkills("packages"),
  ...listSkills("packages/adapters"),
].sort();

for (const file of Object.values(ENTRIES)) {
  if (!existsSync(file)) {
    throw new Error(`${file} is missing. Run pnpm build first.`);
  }
}

const readFences = (file) => {
  const lines = readFileSync(file, "utf8").split("\n");
  const fences = [];
  let open = null;

  for (const [index, line] of lines.entries()) {
    if (open === null) {
      const fence = line.match(/^```(tsx?)\b(.*)$/);

      if (fence === null) {
        continue;
      }

      const properties = fence[2].trim().split(/\s+/);

      const marker = lines
        .slice(0, index)
        .findLast((text) => text.trim() !== "")
        ?.trim();

      const expectError = properties
        .map((property) => property.match(EXPECT_ERROR))
        .find((match) => match !== null);

      open = {
        file,
        line: index + 1,
        extension: fence[1],
        fragment: marker === FRAGMENT,
        skipped: properties.includes("no-check") && marker !== CHECK,
        expectedErrors:
          expectError === undefined ? null : (expectError[1]?.split(",") ?? []),
        body: [],
      };
      continue;
    }

    if (line.startsWith("```")) {
      fences.push(open);
      open = null;
      continue;
    }

    open.body.push(line);
  }

  return fences;
};

const slug = (file) => file.replaceAll(/[^a-z0-9]+/gi, "-");

// The written file names the fence on its first line, so its line n, from 0,
// is line `fence.line + n` of the Markdown.
const writeFence = (directory, name, fence) => {
  const path = resolve(directory, name);
  const location = `// ${fence.file}:${fence.line}`;
  const code = fence.body.join("\n");

  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    fence.fragment
      ? `export const fragment = ( ${location}\n${code}\n);\n`
      : `${location}\n${code}\nexport {};\n`,
  );

  return { ...fence, path };
};

rmSync(OUTPUT, { recursive: true, force: true });

const paths = Object.fromEntries(
  Object.entries(ENTRIES).map(([name, file]) => [name, [resolve(file)]]),
);

const { options } = ts.convertCompilerOptionsFromJson(
  {
    target: "ES2022",
    lib: ["ES2022", "DOM", "DOM.Iterable"],
    module: "ESNext",
    moduleResolution: "Bundler",
    jsx: "react-jsx",
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    verbatimModuleSyntax: true,
    skipLibCheck: true,
    noEmit: true,
    typeRoots: ["node_modules/@types"],
  },
  process.cwd(),
);

const docsFences = files.flatMap(readFences);

const docsProgram = {
  fences: docsFences,
  snippets: docsFences
    .filter((fence) => !fence.skipped)
    .map((fence) =>
      writeFence(
        join(OUTPUT, "docs"),
        `${slug(fence.file)}-${fence.line}.${fence.extension}`,
        fence,
      ),
    ),
  declarations: [
    "scripts/snippets.ambient.d.ts",
    "scripts/snippets.modules.d.ts",
  ],
  options: { ...options, types: ["node"], paths },
};

const skillPrograms = skillFiles.map((file) => {
  const directory = join(OUTPUT, "skills", slug(file));
  const fences = readFences(file);
  const modules = new Set();

  const snippets = fences.flatMap((fence) => {
    const module = fence.body[0]?.match(MODULE_HEADER)?.[1];

    // A module a skipped fence shows still serves the fences that import it.
    if (module !== undefined && !modules.has(module)) {
      modules.add(module);

      const written = writeFence(directory, module, fence);

      return fence.skipped ? [] : [written];
    }

    if (fence.skipped) {
      return [];
    }

    return [writeFence(directory, `L${fence.line}.${fence.extension}`, fence)];
  });

  // Skills import everything they use, so no Node or ambient globals.
  return {
    fences,
    snippets,
    declarations: ["scripts/snippets.modules.d.ts"],
    options: {
      ...options,
      types: [],
      paths: {
        ...paths,
        "src/*": [
          resolve(directory, "src/*"),
          resolve("scripts/snippets.app/*"),
        ],
      },
    },
  };
});

// Every program reads the same libraries and package types: parse them once.
const host = ts.createCompilerHost(options);
const parse = host.getSourceFile;
const parsed = new Map();

host.getSourceFile = (fileName, ...rest) => {
  if (!parsed.has(fileName)) {
    parsed.set(fileName, parse.call(host, fileName, ...rest));
  }

  return parsed.get(fileName);
};

const describe = (diagnostic) =>
  `TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;

const compile = ({ snippets, declarations, options }) => {
  const diagnostics = ts.getPreEmitDiagnostics(
    ts.createProgram({
      rootNames: [
        ...snippets.map((snippet) => snippet.path),
        ...declarations.map((file) => resolve(file)),
      ],
      options,
      host,
    }),
  );

  const failures = [];

  for (const diagnostic of diagnostics) {
    const snippet = snippets.find(
      (candidate) => candidate.path === diagnostic.file?.fileName,
    );

    if (snippet === undefined) {
      const where = diagnostic.file?.fileName ?? "tsc";

      failures.push(
        `${relative(process.cwd(), where)} ${describe(diagnostic)}`,
      );
      continue;
    }

    if (snippet.expectedErrors !== null) {
      continue;
    }

    const { line } = diagnostic.file.getLineAndCharacterOfPosition(
      diagnostic.start ?? 0,
    );

    failures.push(
      `${snippet.file}:${snippet.line + line} ${describe(diagnostic)}`,
    );
  }

  // An `expect-error` fence passes only when it fails with every code it names.
  for (const snippet of snippets) {
    if (snippet.expectedErrors === null) {
      continue;
    }

    const reported = new Set(
      diagnostics
        .filter((diagnostic) => diagnostic.file?.fileName === snippet.path)
        .map((diagnostic) => `TS${diagnostic.code}`),
    );

    const isExpected =
      reported.size > 0 &&
      snippet.expectedErrors.every((code) => reported.has(code));

    if (!isExpected) {
      const expected = snippet.expectedErrors.join(", ") || "an error";
      const got = [...reported].join(", ") || "none";

      failures.push(
        `${snippet.file}:${snippet.line} expected ${expected}, got ${got}`,
      );
    }
  }

  return failures;
};

const programs = [docsProgram, ...skillPrograms];

const failures = programs.flatMap(compile);

const count = (list) => list.flatMap((program) => program.snippets).length;

const skipped = programs
  .flatMap((program) => program.fences)
  .filter((fence) => fence.skipped).length;

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log(
  `Typechecked ${count(programs)} snippets from ${files.length + skillFiles.length} files, ${count(skillPrograms)} of them from skills. Skipped ${skipped} no-check fences.`,
);
