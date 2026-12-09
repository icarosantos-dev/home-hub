import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import jsdoc from 'eslint-plugin-jsdoc';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Syntax selectors banned for security (SEG-01, SEG-03): raw SQL, dynamic code and HTML injection. */
const SECURITY_BANS = [
  {
    selector: "CallExpression[callee.property.name='raw']",
    message: 'sql.raw is forbidden (SEG-01).',
  },
  { selector: "CallExpression[callee.name='eval']", message: 'eval is forbidden (SEG-03).' },
  {
    selector: "NewExpression[callee.name='Function']",
    message: 'new Function is forbidden (SEG-03).',
  },
  {
    selector: "AssignmentExpression[left.property.name='innerHTML']",
    message: 'innerHTML is forbidden (SEG-03).',
  },
  {
    selector: "AssignmentExpression[left.property.name='outerHTML']",
    message: 'outerHTML is forbidden (SEG-03).',
  },
  {
    selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
    message: 'insertAdjacentHTML is forbidden (SEG-03).',
  },
  {
    selector: "CallExpression[callee.object.name='document'][callee.property.name='write']",
    message: 'document.write is forbidden (SEG-03).',
  },
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'dangerouslySetInnerHTML is forbidden (SEG-03).',
  },
];

/** SQL text must be a fixed string: values go through `bind` (SEG-01). Applies to the Worker, not to tests. */
const SQL_BANS = ['prepare', 'exec'].flatMap((method) => [
  {
    selector: `CallExpression[callee.property.name='${method}'] > TemplateLiteral.arguments[expressions.length>0]`,
    message: `Do not interpolate values into SQL; use ${method}('... ?').bind(value) (SEG-01).`,
  },
  {
    selector: `CallExpression[callee.property.name='${method}'] > BinaryExpression.arguments`,
    message: `Do not concatenate SQL text; use ${method}('... ?').bind(value) (SEG-01).`,
  },
]);

/** Layering: shared never imports from client or worker; client and worker never import each other. */
const layerBan = (pattern, message) => ({
  patterns: [{ group: [pattern], message }],
});

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'node_modules/',
      '.wrangler/',
      'coverage/',
      'docs/',
      'floorplan/',
      'reports/',
      '.stryker-tmp/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  sonarjs.configs.recommended,
  prettier,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      'no-console': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'no-restricted-syntax': ['error', ...SECURITY_BANS],
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'scripts/**/*.ts'],
    ignores: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
    plugins: { jsdoc },
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          publicOnly: false,
          require: {
            FunctionDeclaration: true,
            MethodDefinition: true,
            ArrowFunctionExpression: false,
            FunctionExpression: false,
          },
          contexts: ['VariableDeclarator > ArrowFunctionExpression'],
        },
      ],
    },
  },
  {
    files: ['src/client/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/worker/**'], message: 'Client must not import the Worker.' },
            {
              group: ['lucide-react'],
              message:
                'Icons come from <Icon name="..." />; only theme/themes/* import the library.',
            },
          ],
        },
      ],
    },
  },
  {
    // The theme module owns the icon drawings, so it is the only place that imports the icon library.
    files: ['src/client/theme/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        layerBan('**/worker/**', 'Client must not import the Worker.'),
      ],
    },
  },
  {
    // Tests and their helpers may build throwaway statements; production Worker code may not.
    files: ['src/worker/**/*.ts'],
    ignores: ['**/*.test.ts', '**/test-helpers.ts'],
    rules: { 'no-restricted-syntax': ['error', ...SECURITY_BANS, ...SQL_BANS] },
  },
  {
    files: ['src/worker/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        layerBan('**/client/**', 'Worker must not import the client.'),
      ],
    },
  },
  {
    files: ['src/shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/client/**', '**/worker/**'],
              message: 'shared must not import client or worker.',
            },
          ],
        },
      ],
    },
  },
  {
    // Local/CI dev scripts run git, pnpm and cloudflared from PATH on purpose; they are never deployed.
    files: ['scripts/**/*.ts'],
    rules: { 'sonarjs/no-os-command-from-path': 'off' },
  },
  {
    files: ['**/*.test.{ts,tsx}'],
    rules: { 'sonarjs/no-duplicate-string': 'off', 'sonarjs/parameterized-tests': 'off' },
  },
);
