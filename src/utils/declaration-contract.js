export function mapDeclaration(row) {
  const status = String(row.status || '')
    .replaceAll('_', '')
    .toUpperCase();
  const legacy = row.isAuthoritative === false || row.sourceNamespace === 'LEGACY_DECLARATION';
  const approved = status === 'APPROVED' && !legacy && Boolean(row.version);
  const calculation = approved ? row.calculationBreakdown : null;
  const reviewedWeights = approved
    ? calculation?.pillarWeights || row.verifiedAttributes?.pillarWeights || []
    : [];
  const forwarded = row.clubReviewStatus === 'APPROVED' && row.ctsvSubmissionStatus === 'SUBMITTED';
  const canFinalReview = status === 'SUBMITTED' && !legacy && Boolean(row.version) && (
    row.referringClubId ? forwarded && row.capabilities?.canFinalReview === true : row.capabilities?.canFinalReview !== false
  );
  const reviewBlocker = legacy
    ? row.canUpgradeLegacy
      ? 'Sinh viên cần bổ sung học kỳ và minh chứng riêng tư trên ClubHub trước khi CTSV xét duyệt.'
      : 'Hồ sơ lịch sử chỉ dùng để tra cứu.'
    : status !== 'SUBMITTED' || canFinalReview
      ? ''
      : row.referringClubId && !forwarded
        ? 'CLB cần thông qua và chuyển hồ sơ trước khi CTSV xét duyệt.'
        : 'Tài khoản hiện tại chưa được phép quyết định hồ sơ này.';
  return {
    ...row,
    canFinalReview,
    reviewBlocker,
    referenceStateLabel: row.referringClubId
      ? forwarded
        ? 'CLB đã thông qua và chuyển CTSV'
        : 'Chưa hoàn tất tham chiếu CLB'
      : 'Gửi trực tiếp',
    status: { REVISIONREQUESTED: 'NEED_CLARIFICATION' }[status] || status,
    activityName: row.title || row.activityName,
    studentName: row.studentName || (row.userId ? `Sinh viên #${row.userId}` : ''),
    awardedScore: approved ? row.rawPoints : null,
    calculation,
    reviewedWeights,
    referenceLabel: row.referringClubId
      ? `Tham chiếu CLB #${row.referringClubId}`
      : row.isOutsideClub === true || ['EXTERNAL', 'REAL_WORLD'].includes(row.sourceType)
        ? 'Gửi trực tiếp, không qua CLB'
        : 'Chưa có thông tin tham chiếu',
    capability: approved
      ? reviewedWeights.map((item) => item.pillar).join(', ') || row.finalCategory
      : row.finalCategory || row.category || row.proposedAttributes?.pillarWeights?.map((item) => item.pillar).join(', '),
    evidenceUrls: row.evidenceUrl && /^https:\/\//i.test(row.evidenceUrl) ? [row.evidenceUrl] : [],
  };
}

export function declarationReview(row, decision, reason, attributes) {
  const decisions = {
    APPROVED: 'APPROVE',
    REJECTED: 'REJECT',
    NEED_CLARIFICATION: 'REQUEST_REVISION',
  };
  if (!row.version || row.isAuthoritative === false || row.sourceNamespace === 'LEGACY_DECLARATION')
    throw new Error('Hồ sơ cũ cần được sinh viên bổ sung học kỳ và minh chứng riêng tư trước khi xét duyệt.');
  if (!decisions[decision]) throw new Error('Quyết định không hợp lệ.');
  if (decision === 'APPROVED' && !attributes)
    throw new Error('Xác minh thuộc tính đóng góp trước khi duyệt.');
  return {
    decision: decisions[decision],
    reason,
    expectedVersion: row.version,
    ...(decision === 'APPROVED' ? { verifiedAttributes: attributes } : {}),
  };
}
