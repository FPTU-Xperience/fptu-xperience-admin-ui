import test from 'node:test';
import assert from 'node:assert/strict';
import { mapQuest, questPayload } from '../src/pages/quests/quest-contract.js';

test('editing a joined quest preserves frozen criteria and submits the server version', () => {
  const quest = mapQuest({
    id: 'q1',
    title: 'School task',
    semesterCode: 'FALL2026',
    version: 'v1',
    joinedCount: 2,
    completedCount: 1,
    targetParticipants: 20,
    status: 'published',
    criteria: { policyVersion: 'policy' },
  });
  const body = questPayload(
    { ...quest, name: 'Updated name', deadline: '2026-12-20' },
    quest,
    'SPRING2027',
  );
  assert.equal(body.expectedVersion, 'v1');
  assert.equal(body.title, 'Updated name');
  for (const key of ['criteria', 'semesterCode', 'deadline', 'rewardXp'])
    assert.equal(key in body, false);
});

test('new quest sends configured verified criteria with canonical semester and no extra XP', () => {
  const criteria = { targetPillar: 'Academic', eligibleActivityIds: [12], policyVersion: 'policy' };
  const body = questPayload({ name: 'Task', target: '30', criteria }, {}, 'FALL2026');
  assert.deepEqual(body.criteria, criteria);
  assert.equal(body.semesterCode, 'FALL2026');
  assert.equal(body.status, 'draft');
  assert.equal(body.rewardXp, 0);
});
