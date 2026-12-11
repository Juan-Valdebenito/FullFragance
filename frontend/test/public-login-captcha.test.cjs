/* eslint-disable @typescript-eslint/no-require-imports -- Isolated component event harness. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");

test("el formulario público muestra el desafío solicitado y envía su token al reintentar", async t => {
  const state = [];
  let cursor = 0;
  const submissions = [];
  const redirects = [];
  class ApiError extends Error { constructor(message) { super(message); this.captchaRequired = true; } }
  const TurnstileChallenge = () => null;
  const imports = {
    react: { useState: initial => {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], value => { state[index] = typeof value === "function" ? value(state[index]) : value; }];
    } },
    "next/link": () => null,
    "next/navigation": { useRouter: () => ({ push: url => redirects.push(url) }) },
    "@/shared/api/client": { ApiError, api: { login: async body => {
      submissions.push(body);
      if (!body.captchaToken) throw new ApiError("Completa la verificación de seguridad.");
    } } },
    "@/shared/auth/SessionContext": { useOptionalSession: () => null },
    "@/shared/navigation/safeReturnPath": { safeReturnPath: (_next, fallback) => fallback },
    "./GoogleAuthButton": { GOOGLE_LOGIN_ENABLED: false },
    "./TurnstileChallenge": { TurnstileChallenge, TURNSTILE_SITE_KEY: "test-public-site-key" },
    "./AuthPanel.module.css": { default: {} },
  };
  const filename = path.resolve(__dirname, "../src/features/auth/components/AuthPanel.tsx");
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.require = name => name in imports ? imports[name] : require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, filename);
  function render() { cursor = 0; return loaded.exports.AuthPanel({ mode: "login" }); }
  function find(element, type) {
    if (!element || typeof element !== "object") return undefined;
    if (element.type === type) return element;
    for (const child of React.Children.toArray(element.props?.children)) {
      const found = find(child, type);
      if (found) return found;
    }
  }
  t.mock.method(global, "FormData", function () {
    this.get = key => ({ email: "customer@example.test", password: "test-only-password" })[key];
  });
  const previousWindow = global.window;
  global.window = { location: { search: "" } };
  t.after(() => { if (previousWindow === undefined) delete global.window; else global.window = previousWindow; });
  const event = { preventDefault() {}, currentTarget: {} };
  assert.equal(find(render(), TurnstileChallenge), undefined);
  await find(render(), "form").props.onSubmit(event);
  const challenged = render();
  const widget = find(challenged, TurnstileChallenge);
  assert.ok(widget, JSON.stringify(state));
  assert.equal(widget.props.action, "login");
  assert.equal(find(challenged, "button").props.disabled, true);
  widget.props.onToken("public-login-token");
  assert.equal(find(render(), "button").props.disabled, false);
  await find(render(), "form").props.onSubmit(event);
  assert.deepEqual(submissions[1], { email: "customer@example.test", password: "test-only-password", captchaToken: "public-login-token" });
  assert.deepEqual(redirects, ["/dashboard"]);
  assert.notEqual(find(render(), TurnstileChallenge).key, widget.key);
});
