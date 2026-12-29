'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      'docs/**',
      'threads/**',
      'test/artifacts/**',
      '.freebuff/**',
      '.build/**',
      '.cloud-attachments/**',
      '.qc-work/**',
      '.radiant-inspect/**',
      'bot-base/**',
      'tools/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-control-regex': 'off',
    },
  },
  {
    files: ['renderer/**/*.js'],
    languageOptions: {
      sourceType: 'script',
    },
  },
  {
    // The renderer is one program split across classic scripts that share the
    // global scope. no-undef cannot see the names declared in the script that
    // loaded before this one, so it would flag every shared helper as missing.
    // The node tests and the Electron browser tests execute the real files.
    files: ['renderer/app*.js', 'renderer/doctor.js', 'renderer/startup.js', 'renderer/security.js', 'renderer/winsettings.js', 'renderer/restorepoints.js', 'renderer/drivers.js', 'renderer/repair.js', 'renderer/hosts.js', 'renderer/impact.js', 'renderer/restart.js', 'renderer/shutdown.js', 'renderer/memory.js', 'renderer/firmware.js', 'renderer/proxy.js', 'renderer/network.js', 'renderer/pagefile.js', 'renderer/sharing.js', 'renderer/sleep.js', 'renderer/time.js', 'renderer/crashdump.js', 'renderer/power.js', 'renderer/privacy.js', 'renderer/defender.js', 'renderer/services.js', 'renderer/path.js', 'renderer/features.js', 'renderer/wifi.js', 'renderer/accounts.js', 'renderer/agent.js'],
    rules: {
      'no-undef': 'off',
    },
  }
];
