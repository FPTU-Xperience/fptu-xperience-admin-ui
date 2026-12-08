import test from 'node:test';
import assert from 'node:assert/strict';
import { mapDeclaration, declarationReview } from '../src/utils/declaration-contract.js';

test('club referrals show their actual stage and cannot be finalized before forwarding', () => {
  const source = {
    referringClubId: 7,
    status: 'SUBMITTED',
    clubReviewStatus: 'PENDING',
    ctsvSubmissionStatus: 'NOT_SUBMITTED',
    version: 'current-server-version',
  };
  assert.equal(mapDeclaration(source).canFinalReview, false);
  const forwarded = mapDeclaration({
    ...source,
    clubReviewStatus: 'APPROVED',
    ctsvSubmissionStatus: 'SUBMITTED',
    capabilities: { canFinalReview: true },
    clubReviewReason: 'Verified at club',
    clubReviewedBy: 10,
    ctsvSubmittedBy: 11,
  });
  assert.equal(forwarded.canFinalReview, true);
  assert.equal(forwarded.reviewBlocker, '');
  assert.match(forwarded.referenceLabel, /#7/);
  assert.equal(forwarded.clubReviewReason, 'Verified at club');
  assert.match(forwarded.referenceStateLabel, /chuyển CTSV/);
  assert.equal(mapDeclaration({ ...source, capabilities: { canFinalReview: true } }).canFinalReview, false);
  assert.equal(
    mapDeclaration({ ...source, capabilities: { canFinalReview: false } }).canFinalReview,
    false,
  );
});

test('historical declarations cannot receive decisions or display a preview as ledger XP', () => {
  const pending = mapDeclaration({ status: 'Submitted', sourceNamespace: 'LEGACY_DECLARATION', isAuthoritative: false, canUpgradeLegacy: true });
  assert.equal(pending.canFinalReview, false);
  assert.match(pending.reviewBlocker, /bổ sung học kỳ và minh chứng/);
  assert.throws(() => declarationReview(pending, 'APPROVED', 'Historical record'));
  assert.equal(mapDeclaration({ status: 'Approved', isAuthoritative: false, rawPoints: 42 }).awardedScore, null);
});

test('a current direct submission can be reviewed and an explicit denial remains read-only', () => {
  const submitted = { status: 'SUBMITTED', version: 'current-server-version' };
  assert.equal(mapDeclaration(submitted).canFinalReview, true);
  const denied = mapDeclaration({ ...submitted, capabilities: { canFinalReview: false } });
  assert.equal(denied.canFinalReview, false);
  assert.match(denied.reviewBlocker, /chưa được phép quyết định/);
});

test('approved declarations show awarded points and reviewed weights', () => {
  const row = {
    status: 'Approved',
    version: 'v2',
    rawPoints: 24,
    proposedAttributes: { pillarWeights: [{ pillar: 'Research', weight: 1 }] },
  };
  const pillarWeights = [{ pillar: 'Academic', weight: 0.75 }, { pillar: 'Community', weight: 0.25 }];
  const calculationBreakdown = { tierBase: 30, cappedRoleScale: 0.8, resultBonus: 0, pillarWeights };
  const approved = mapDeclaration({ ...row, calculationBreakdown });
  assert.equal(approved.awardedScore, 24);
  assert.equal(approved.capability, 'Academic, Community');
  assert.deepEqual(approved.reviewedWeights, pillarWeights);
  assert.equal(mapDeclaration(row).capability, undefined);
  assert.equal(mapDeclaration({ ...row, status: 'Submitted', calculationBreakdown }).calculation, null);
});

test('versioned canonical declaration is displayed without fabricating a score or public evidence URL', () => {
  const mapped = mapDeclaration({
    id: 'c1',
    userId: 8,
    title: 'Project',
    status: 'REVISION_REQUESTED',
    rawPoints: 0,
    evidenceRefs: ['private-id'],
    proposedAttributes: { pillarWeights: [{ pillar: 'Research', weight: 1 }] },
  });
  assert.equal(mapped.activityName, 'Project');
  assert.equal(mapped.status, 'NEED_CLARIFICATION');
  assert.equal(mapped.awardedScore, null);
  assert.deepEqual(mapped.evidenceUrls, []);
  assert.deepEqual(mapped.evidenceRefs, ['private-id']);
});

test('canonical review carries server version and verified attributes; revision/reject do not award', () => {
  const row = { version: 'v1' },
    attributes = {
      tier: 'T2',
      role: 'Participant',
      scale: 'Club',
      result: 'None',
      pillarWeights: [{ pillar: 'Research', weight: 1 }],
    };
  assert.deepEqual(declarationReview(row, 'APPROVED', 'Checked evidence', attributes), {
    decision: 'APPROVE',
    expectedVersion: 'v1',
    reason: 'Checked evidence',
    verifiedAttributes: attributes,
  });
  assert.equal(
    declarationReview(row, 'NEED_CLARIFICATION', 'Clarify source').decision,
    'REQUEST_REVISION',
  );
  assert.equal(
    Object.hasOwn(declarationReview(row, 'REJECTED', 'Invalid'), 'verifiedAttributes'),
    false,
  );
  assert.throws(() => declarationReview(row, 'APPROVED', 'Check'));
});
