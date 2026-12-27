import { profileLeader, profileMemberCount } from '../src/utils/club-profile.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { responseMessage, errorMessage } from '../src/services/error-message.js';
import { seasonLabel } from '../src/utils/format.js';
import { auditFeedPage } from '../src/utils/audit-feed.js';
import { validSettings } from '../src/utils/settings.js';
import { questLabel } from '../src/pages/quests/quest-contract.js';

test('Infrastructure details never appear in errors, including nested failures', () => {
  for (const status of [400, 403, 409, 500, 503]) {
    for (const text of [
      'TCP Provider: server unavailable',
      'Không tải được. SqlException: 127.0.0.1',
      '<html>Server lỗi</html>',
      '{"lỗi":"abc"}',
    ]) {
      const data = { error: { message: text } };
      assert.equal(errorMessage(data, 'Ẩn'), 'Ẩn');
      assert.ok(!responseMessage(data, status).includes(text));
    }
  }
  assert.equal(responseMessage({ message: 'Thiếu lý do.' }, 400), 'Thiếu lý do.');
  assert.match(responseMessage(null, 403), /quyền/);
  assert.match(responseMessage(null, 409), /thay đổi/);
  assert.match(responseMessage(null, 500, 'POST'), /kiểm tra lại trạng thái/);
});

test('Semester and quest display labels preserve unknown source values', () => {
  assert.equal(seasonLabel('SPRING2027'), 'Spring 2027');
  assert.equal(seasonLabel('FA26'), 'Fall 2026');
  assert.equal(seasonLabel('custom'), 'custom');
  assert.equal(questLabel('CultureSports'), 'Văn hóa và thể thao');
  assert.equal(questLabel('Custom'), 'Custom');
});

test('A partial settings read cannot enable a full update', () => {
  const settings = {
    googleDomain: 'example.test',
    timetableUrl: null,
    digest: 'weekly',
    rateLimit: 10,
    retention: 30,
    inAppNotifications: false,
    emailNotifications: false,
  };
  assert.equal(validSettings(settings), true);
  for (const key of Object.keys(settings)) {
    const partial = { ...settings };
    delete partial[key];
    assert.equal(validSettings(partial), false);
  }
  assert.equal(validSettings({ discoveryCapture: {} }), false);
});

test('Audit list translates known actions and keeps the complete original event', () => {
  const event = {
    id: 'a',
    actorRoles: ['STUDENT_AFFAIRS_ADMIN'],
    action: 'UPDATE_SEMESTER',
    outcome: 'SUCCESS',
    correlationId: 'ref',
    metadata: { nested: [1, 2] },
  };
  const [row] = auditFeedPage({ items: [event], pagination: { totalItems: 1 } }).items;
  assert.equal(row.summary.title, 'Cập nhật học kỳ');
  assert.equal(row.summary.actor, 'Công tác sinh viên');
  assert.equal(row.summary.outcome, 'Thành công');
  assert.deepEqual(row.event, event);
});

test('Club profile uses only approved members and a single active appointment', () => {
  const profile = {
    members: [{ status: 'Approved' }, { status: 'PENDING' }, { status: 'APPROVED' }],
    managers: [
      { isActive: false, managerName: 'A' },
      { isActive: true, managerName: 'B' },
    ],
  };
  assert.equal(profileMemberCount(profile), 2);
  assert.equal(profileMemberCount({ ...profile, memberCount: 0 }), 0);
  assert.equal(profileMemberCount({}), null);
  assert.equal(profileLeader(profile), 'B');
  assert.equal(profileLeader({ managers: [] }), null);
});
