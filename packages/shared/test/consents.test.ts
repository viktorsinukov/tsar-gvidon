import { test } from "node:test";
import assert from "node:assert/strict";
import { missingSignupConsents } from "../src/legal/consents";

test("новый пользователь: нужны обе галочки — условия и отдельное согласие на ПДн", () => {
  assert.deepEqual(missingSignupConsents({ isNew: true, terms: true, personalData: true }), []);
  assert.deepEqual(missingSignupConsents({ isNew: true, terms: true, personalData: false }), ["personal_data"]);
  assert.deepEqual(missingSignupConsents({ isNew: true, terms: false, personalData: true }), ["terms"]);
  assert.deepEqual(missingSignupConsents({ isNew: true, terms: false, personalData: false }), ["terms", "personal_data"]);
});

test("повторный вход: согласия уже даны, галочки не нужны", () => {
  assert.deepEqual(missingSignupConsents({ isNew: false, terms: false, personalData: false }), []);
});
