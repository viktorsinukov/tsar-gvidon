import { test } from "node:test";
import assert from "node:assert/strict";
import { COURSE_ROLES, DEFAULT_LESSONS, courseProgress, isCourseRole } from "../src/referral/course";

test("мини-курс: по 4 урока каждой роли партнёра, последний — что нельзя", () => {
  for (const role of COURSE_ROLES) {
    const lessons = DEFAULT_LESSONS[role];
    assert.equal(lessons.length, 4, role);
    assert.equal(lessons[3]?.title, "Чего делать нельзя");
    for (const l of lessons) {
      assert.ok(l.title.length > 0 && l.title.length <= 80, l.title);
      assert.ok(l.body.length > 0 && l.body.length <= 2000);
      // Курс не обещает больше, чем даёт сайт: 1 000 ₽ пригласившему, гостю — ничего сверх правил
      assert.doesNotMatch(l.body, /2\s?000\s?₽|скидк[уа] от себя/i);
    }
  }
});

test("прогресс курса", () => {
  assert.deepEqual(courseProgress(0, 4), { done: 0, total: 4, percent: 0, finished: false });
  assert.deepEqual(courseProgress(1, 4), { done: 1, total: 4, percent: 25, finished: false });
  assert.deepEqual(courseProgress(4, 4), { done: 4, total: 4, percent: 100, finished: true });
  assert.deepEqual(courseProgress(5, 4), { done: 4, total: 4, percent: 100, finished: true }, "лишние отметки не дают больше 100 %");
  assert.deepEqual(courseProgress(0, 0), { done: 0, total: 0, percent: 0, finished: false });
});

test("курс — только для партнёров", () => {
  assert.equal(isCourseRole("owner"), true);
  assert.equal(isCourseRole("bather"), true);
  assert.equal(isCourseRole("client"), false);
  assert.equal(isCourseRole("admin"), false);
});

test("тексты курса правит маркетинг; поддержка и продажи — нет", async () => {
  const { can, effectivePermissions } = await import("../src/access/permissions");
  assert.ok(can(effectivePermissions(["marketing"]), "course.edit"));
  assert.ok(can(effectivePermissions(["admin"]), "course.edit"));
  assert.ok(!can(effectivePermissions(["support"]), "course.view"));
  assert.ok(!can(effectivePermissions(["sales"]), "course.edit"));
});
