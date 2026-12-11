import assert from 'node:assert/strict';
import test from 'node:test';
import { fundingActivityStatus, fundingSource, readFundingActivity } from '../src/pages/feature-hubs/raw-funding-activities.js';
import { activityDescription } from '../src/utils/activity-description.js';

test('funding status follows activity dates and closing approval independently of the ledger', () => {
  const held = { status: 'RESERVED' };
  const scheduled = { activity: { status: 'SCHEDULED', publicationStatus: 'PUBLISHED', start: 10, end: 20 } };
  const completed = { activity: { status: 'COMPLETED' } };
  assert.equal(fundingActivityStatus(held, scheduled, 9)[0], 'Sắp diễn ra');
  assert.equal(fundingActivityStatus(held, scheduled, 10)[0], 'Đang hoạt động');
  assert.equal(fundingActivityStatus(held, scheduled, 20)[0], 'Đã qua lịch');
  assert.equal(fundingActivityStatus(held, { activity: { ...scheduled.activity, phase: 'LIVE' } }, 20)[0], 'Đang hoạt động');
  assert.equal(fundingActivityStatus(held, { activity: { ...scheduled.activity, publicationStatus: 'DRAFT' } }, 15)[0], 'Chưa công bố');
  assert.equal(fundingActivityStatus(held, { ...completed, closingApproved: false })[0], 'Chờ nghiệm thu');
  assert.equal(fundingActivityStatus(held, { ...completed, closingApproved: true })[0], 'Đã nghiệm thu');
  assert.equal(fundingActivityStatus(held, completed)[0], 'Chưa rõ nghiệm thu');
  assert.equal(fundingActivityStatus({ status: 'SETTLED' })[0], 'Đã nghiệm thu');
  assert.equal(fundingActivityStatus(held, { activity: { status: 'CANCELLED' } })[0], 'Đã hủy');
  assert.equal(fundingActivityStatus(held, { plan: { status: 'APPROVED' } })[0], 'Chờ gắn hoạt động');
});

test('funding metadata uses the approved plan title and resolves only the matching reservation', async () => {
  const reservation = { id: 'allocation-id', sourceKey: 'APPLICATION:2061', status: 'RESERVED' };
  assert.deepEqual(fundingSource(reservation), { applicationId: 2061, activityId: null });
  assert.deepEqual(fundingSource({ sourceKey: 'CAMPUS:4' }), { applicationId: null, activityId: 4 });
  const signal = new AbortController().signal;
  const calls = [];
  const plan = { id: 2061, clubId: 1, title: 'Ngày hội sách', status: 'APPROVED', activityId: 2218 };
  const responses = {
    '/api/activity-applications/2061': plan,
    '/api/activities/2218': { id: 2218, clubId: 1, title: 'Ngày hội sách', status: 'Completed', fundingReservationId: 'another-id' },
    '/api/activities/2218/closing-report': { available: true, report: { status: 'FINALIZED' } },
  };
  const api = { request: async (path, options) => {
    assert.equal(options.signal, signal);
    calls.push(path);
    return responses[path];
  } };
  assert.deepEqual(await readFundingActivity(api, reservation, 1, signal), { plan });
  assert.equal(calls.length, 2);
  responses['/api/activities/2218'].fundingReservationId = reservation.id;
  const matched = await readFundingActivity(api, reservation, 1, signal);
  assert.equal(matched.activity.id, 2218);
  assert.equal(matched.activity.title, 'Ngày hội sách');
  assert.equal(matched.closingApproved, true);
});

test('activity review shows the text of ClubHub descriptions and supports older plain text', () => {
  const prefix = 'clubhub-rich-text:v1\n';
  const rich = prefix + JSON.stringify([
    { tag: 'p', children: ['Hoạt động ', { tag: 'strong', children: ['QA'] }] },
    { tag: 'p', children: ['Nội bộ CLB'] },
    { tag: 'p', children: [] },
  ]);
  assert.equal(activityDescription(rich), 'Hoạt động QA\nNội bộ CLB');
  assert.equal(activityDescription('Mô tả cũ'), 'Mô tả cũ');
  assert.equal(activityDescription(prefix + 'bad json'), '');
});
