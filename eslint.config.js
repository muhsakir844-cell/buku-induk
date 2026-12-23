import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'storage/**/*', 'server/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
