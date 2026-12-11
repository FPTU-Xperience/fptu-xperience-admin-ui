import test from 'node:test';
import assert from 'node:assert/strict';
import { operationKey } from '../src/utils/operation-key.js';
import { semesterBenchmarks } from '../src/utils/semester-policy.js';
import { clubDirectoryParams } from '../src/utils/club-scope.js';
import { auditFeedPage } from '../src/utils/audit-feed.js';
import { activityReviewError } from '../src/utils/activity-review-error.js';

test('declaration review keys fit API limits and distinguish identity and decision', async () => {
  const id = '12345678-1234-1234-1234-123456789012';
  const body = { decision: 'APPROVED', expectedVersion: 'v1' };
  const key = await operationKey('declaration', id, body);
  assert.match(key, /^[\x21-\x7e]{1,100}$/);
  assert.equal(key, await operationKey('declaration', id, body));
  assert.notEqual(key, await operationKey('declaration', 'other', body));
  assert.notEqual(key, await operationKey('declaration', id, { ...body, decision: 'REJECTED' }));
  assert.notEqual(key, await operationKey('declaration', id, { ...body, expectedVersion: 'v2' }));
});

test('policy records follow the viewed semester without falling back to active', () => {
  const rows = [
    { id: 1, semesterCode: 'FA26', isActive: true },
    { id: 2, semesterCode: 'SPRING2027' },
  ];
  assert.deepEqual(semesterBenchmarks(rows, 'FALL2026'), [rows[0]]);
  assert.deepEqual(semesterBenchmarks(rows, 'FA2026'), [rows[0]]);
  assert.deepEqual(semesterBenchmarks(rows, 'SPRING2027'), [rows[1]]);
  assert.deepEqual(semesterBenchmarks(rows, 'SUMMER2026'), []);
  assert.throws(() => semesterBenchmarks(null, 'FALL2026'));
});

test('campus directory requests cannot override the staff campus', () => {
  const actor = { roles: ['STUDENT_AFFAIRS_ADMIN'], campusCode: 'HCM' };
  assert.deepEqual(clubDirectoryParams(actor, { campus: 'HAN', page: 2 }), {
    campus: 'HCM',
    page: 2,
  });
  assert.throws(() => clubDirectoryParams({ roles: ['STUDENT_AFFAIRS_ADMIN'] }));
  assert.deepEqual(clubDirectoryParams({ roles: ['ADMIN'] }, { page: 1 }), { page: 1 });
});

test('audit uses server total and preserves historical values without fabricated dates', () => {
  const page = auditFeedPage({
    items: [
      { id: 'a', actorEmail: 'admin@example.test', metadata: { clubId: 1062, approved: true } },
    ],
    pagination: { totalItems: 41 },
  });
  assert.equal(page.total, 41);
  assert.equal(page.items[0].actor, 'admin@example.test');
  assert.equal(page.items[0].at, null);
  assert.match(page.items[0].detail, /clubId: 1062/);
  assert.throws(() => auditFeedPage({ items: [] }));
});

test('funding failures explain which prerequisite is missing', () => {
  assert.match(activityReviewError({ code: 'RAW_FUNDING_NOT_GRANTED' }), /chưa được cấp quỹ/);
  assert.match(activityReviewError({ code: 'RAW_BUDGET_EXCEEDED' }), /vượt/);
  assert.match(activityReviewError({ code: 'APPLICATION_SCHEDULE_EXPIRED' }), /cập nhật lịch/);
  assert.match(activityReviewError({ code: 'ACTION_AWARD_LIMIT_BELOW_PLAN' }), /Yêu cầu bổ sung/);
});
