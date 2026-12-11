import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: [".next/**", "node_modules/**", "playwright-report/**", "test-results/**", "next-env.d.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    plugins: { "@next/next": nextPlugin, "react-hooks": reactHooks },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      ...reactHooks.configs.recommended.rules,
      // Правило для React Compiler, который мы не включаем: наши эффекты подхватывают данные из localStorage,
      // браузера и сервера при открытии — это штатный приём. Пересмотреть при включении компилятора.
      "react-hooks/set-state-in-effect": "off",
      "@next/next/no-html-link-for-pages": "off",
      // Безопасность: никакого выполнения строк как кода и вставки сырого HTML
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Вставка сырого HTML запрещена (XSS). Используйте обычный текст или санитайзер по согласованию.",
        },
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: "innerHTML запрещён (XSS).",
        },
      ],
      "no-console": ["warn", { allow: ["info", "warn", "error"] }],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["e2e/**", "scripts/**", "playwright.config.ts"],
    rules: { "no-console": "off" },
  },
);
