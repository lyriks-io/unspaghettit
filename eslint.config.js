import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import prettier from 'eslint-config-prettier';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Flat ESLint config (ESLint 9). Type-checking is owned by `npm run check`
 * (svelte-check); this layer adds the correctness/cleanliness rules svelte-check
 * doesn't: unused vars, unreachable code, accidental `any`, Svelte template
 * mistakes. We run the NON-type-checked tseslint preset on purpose — it's fast,
 * needs no `parserOptions.project`, and the type-aware rules would duplicate
 * what svelte-check already enforces.
 *
 * eslint-config-prettier is applied last so formatting is left entirely to
 * Prettier — ESLint never fights the formatter.
 */
// The layers of a feature, enforced: a dependency points inward. What breaks the
// rule today is listed here, and these lists only shrink. An entry marked
// "through an entry" reaches an outer layer of ANOTHER feature through that
// feature's public entry, which the import pattern alone cannot see: the debt is
// real and stays listed until the dependency is turned around.
const DOMAIN_LAYER_DEBT = [
  'src/features/lyriks-community/domain/upgradeOffer.ts',
  // through an entry: the run result types of simulator/application.
  'src/features/verification/domain/aggregateVerdict.ts'
];
const APPLICATION_LAYER_DEBT = [
  'src/features/behavior-digest/application/digestComposition.ts',
  'src/features/diagram-projection/application/projectionComposition.ts',
  // through an entry: behavior-digest's markdown exporter (infrastructure).
  'src/features/mcp-tools/application/tools/getDigest.ts'
];
const PRESENTATION_LAYER_DEBT = [
  'src/features/app-shell/presentation/resetLocalData.ts',
  'src/features/app-shell/presentation/stores/hubDirectoryStore.svelte.ts',
  'src/features/behavior-model/presentation/stores/featuresStore.svelte.ts',
  'src/features/builder-mode/presentation/stores/builderModeStore.svelte.ts',
  'src/features/diagram-projection/presentation/components/MermaidDiagram.svelte',
  'src/features/diagram-projection/presentation/components/ProjectionViewer.svelte',
  'src/features/global-search/presentation/stores/globalSearchStore.svelte.ts',
  'src/features/library/presentation/components/LibraryDialog.svelte',
  // through an entry: tutorial's first feature tour (infrastructure).
  'src/features/projects/presentation/components/ProjectsIndex.svelte',
  'src/features/projects/presentation/services/projectBundleClient.ts',
  'src/features/tutorial/presentation/components/GettingStartedBanner.svelte',
  'src/features/tutorial/presentation/stores/tourStore.svelte.ts'
];
// A feature reaches another one only through its public entries: `$features/<name>`
// (index.ts), `$features/<name>/ui` (its Svelte components and stores) and, from a
// test, `$features/<name>/testing` (the adapters and seeded models its tests share).
// A feature never imports its own entries: inside a feature, files import each other.
// What breaks the rule today is listed here, and this list only shrinks.
const FEATURE_API_DEBT = [];
const FEATURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'src', 'features');
const ENTRIES = new Set(['', 'index', 'index.ts', 'ui', 'ui.ts']);
const TEST_ENTRIES = new Set(['testing', 'testing.ts']);
const featureOf = (absolute) => {
  const relative = path.relative(FEATURES_DIR, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  const [feature, ...rest] = relative.split(path.sep);
  return { feature, rest: rest.join('/') };
};
const featureBoundaries = {
  rules: {
    'public-api': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          internal:
            "Import the {{feature}} feature through its public entry ('$features/{{feature}}', '$features/{{feature}}/ui', or '$features/{{feature}}/testing' from a test), not '{{source}}'.",
          testingFromCode:
            "'$features/{{feature}}/testing' holds test fixtures: production code imports '$features/{{feature}}'.",
          ownEntry:
            "A feature does not import its own public entry ('{{source}}'): import the file inside the feature."
        }
      },
      create(context) {
        const file = context.filename;
        const from = featureOf(file);
        if (!from) return {};
        const isTest =
          /\.(test|spec)\.ts$/.test(file) || file.includes(`${path.sep}__tests__${path.sep}`);
        const check = (node, source) => {
          if (typeof source !== 'string') return;
          let target;
          if (source === '$features' || source.startsWith('$features/'))
            target = path.join(FEATURES_DIR, source.slice('$features'.length));
          else if (source.startsWith('.')) target = path.resolve(path.dirname(file), source);
          else return;
          const to = featureOf(target);
          if (!to || !to.feature) return;
          if (to.feature === from.feature) {
            if (
              source.startsWith('$features/') &&
              (ENTRIES.has(to.rest) || TEST_ENTRIES.has(to.rest))
            )
              context.report({ node, messageId: 'ownEntry', data: { source } });
            return;
          }
          if (ENTRIES.has(to.rest)) return;
          if (TEST_ENTRIES.has(to.rest)) {
            if (!isTest)
              context.report({ node, messageId: 'testingFromCode', data: { feature: to.feature } });
            return;
          }
          context.report({ node, messageId: 'internal', data: { feature: to.feature, source } });
        };
        const fromSource = (node) => check(node.source, node.source?.value);
        return {
          ImportDeclaration: fromSource,
          ExportNamedDeclaration: fromSource,
          ExportAllDeclaration: fromSource,
          ImportExpression: (node) => check(node.source, node.source?.value),
          TSImportType: (node) => check(node, node.argument?.literal?.value ?? node.argument?.value)
        };
      }
    }
  }
};

const inward = (files, debt, group, message) => ({
  files,
  ignores: ['**/*.test.ts', ...debt],
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group, message }] }] }
});

export default ts.config(
  {
    // Generated, vendored, and build output — never our code to lint.
    ignores: [
      'build/',
      'dist/',
      '.svelte-kit/',
      'node_modules/',
      'coverage/',
      'test-results/',
      'playwright-report/',
      'samples/',
      'static/',
      'src/lib/views/**',
      '**/*.d.ts',
      // CommonJS CLI/build shims — thin wrappers, and the Svelte core-rule
      // bridge crashes on commonjs-parsed files. Linted by neither layer; their
      // logic lives in the .ts sources that ARE linted.
      '**/*.cjs'
    ]
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  ...svelte.configs['flat/recommended'],
  prettier,
  ...svelte.configs['flat/prettier'],
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser }
    },
    rules: {
      // The codebase deliberately avoids `any` (the few escapes are explicit
      // `as unknown as` casts at serialization boundaries), so keep this an error.
      '@typescript-eslint/no-explicit-any': 'error',
      // Dynamic code construction is a real smell; the only legitimate uses are
      // two codegen tests that already carry a local disable directive.
      'no-new-func': 'error',
      // A regular expression may have to match a French message, whose typography
      // holds no-break spaces.
      'no-irregular-whitespace': ['error', { skipRegExps: true }],
      // Allow intentionally-unused names when prefixed with `_` (e.g. `_evt`,
      // destructured rest used only to drop a key).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true
        }
      ]
    }
  },
  {
    // Svelte components are parsed by svelte-eslint-parser with the TS parser
    // for their <script lang="ts"> blocks.
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: { parser: ts.parser }
    },
    rules: {
      // Reading a rune (e.g. `filteredGraph.nodes;`) as a bare statement inside
      // `$effect(() => { ... })` is the idiomatic way to register a reactive
      // dependency in Svelte 5. It reads as a "useless expression" to ESLint but
      // is load-bearing, so this rule is off for components.
      '@typescript-eslint/no-unused-expressions': 'off',
      // This rule checks ignore-directive necessity against the plugin's own
      // bundled Svelte compiler, which lags the project's Svelte version — so it
      // false-flags directives that `svelte-check` (the source of truth for
      // compiler warnings) still needs. Leave necessity enforcement to check.
      'svelte/no-unused-svelte-ignore': 'off'
    }
  },
  {
    files: ['src/features/**/*.ts', 'src/features/**/*.svelte'],
    ignores: FEATURE_API_DEBT,
    plugins: { features: featureBoundaries },
    rules: { 'features/public-api': 'error' }
  },
  inward(
    ['src/features/*/domain/**/*.ts'],
    DOMAIN_LAYER_DEBT,
    ['**/application/**', '**/infrastructure/**', '**/presentation/**', '$features/*/ui'],
    'A domain depends on no outer layer.'
  ),
  inward(
    ['src/features/*/application/**/*.ts'],
    APPLICATION_LAYER_DEBT,
    ['**/infrastructure/**', '**/presentation/**', '$features/*/ui'],
    'An application layer reaches infrastructure through a port.'
  ),
  inward(
    ['src/features/*/presentation/**/*.ts', 'src/features/*/presentation/**/*.svelte'],
    PRESENTATION_LAYER_DEBT,
    ['**/infrastructure/**'],
    'Presentation reaches infrastructure through the container.'
  ),
  {
    // The shared kernel sits under every feature: it depends on none of them, nor
    // on the composition root that wires them together (src/composition).
    files: ['src/shared/**/*.ts', 'src/shared/**/*.svelte'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '$features',
                '$features/**',
                '$composition',
                '$composition/**',
                '**/features/**',
                '**/composition/**'
              ],
              message: 'Shared code depends on no feature and not on the composition root.'
            }
          ]
        }
      ]
    }
  }
);
