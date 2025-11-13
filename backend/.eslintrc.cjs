module.exports = {
  root: true,
  env: {
    node: true,
    jest: false,
  },
  parser: "@typescript-eslint/parser",
  parserOptions: {
    project: ["./tsconfig.json"],
    tsconfigRootDir: __dirname,
    sourceType: "module",
  },
  plugins: ["@typescript-eslint", "unused-imports", "prettier", "import"],
  extends: [
    "plugin:@typescript-eslint/recommended",
    "plugin:import/recommended",
    "plugin:prettier/recommended"
  ],
  ignorePatterns: ["dist", "node_modules"],
  rules: {
    "unused-imports/no-unused-imports": "error",
    "prettier/prettier": ["error", { "endOfLine": "auto" }],
    "import/order": [
      "warn",
      {
        "alphabetize": { "order": "asc", "caseInsensitive": true },
        "newlines-between": "always",
        "groups": [["builtin", "external"], ["internal"], ["parent", "sibling", "index"]]
      }
    ]
  }
};
