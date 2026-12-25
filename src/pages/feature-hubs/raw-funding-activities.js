const applicationStates = {
  DRAFT: 'Bản nháp kế hoạch',
  SUBMITTED: 'Chờ duyệt kế hoạch',
  REVISION_REQUESTED: 'Chờ bổ sung kế hoạch',
  REJECTED: 'Kế hoạch bị từ chối',
};

export function fundingSource(row) {
  const match = /^(APPLICATION|CAMPUS):([1-9]\d*)$/.exec(row.sourceKey);
  return {
    applicationId: match?.[1] === 'APPLICATION' ? Number(match[2]) : null,
    activityId: row.activityId ?? (match?.[1] === 'CAMPUS' ? Number(match[2]) : null),
  };
}

export async function readFundingActivity(api, row, clubId, signal) {
  const { applicationId, activityId } = fundingSource(row);
  const request = (path) => api.request(path, { signal }).catch((error) => {
    if (signal.aborted) throw error;
    return null;
  });
  const application = !activityId && applicationId
    ? await request(`/api/activity-applications/${applicationId}`)
    : null;
  const plan = application && Number(application.id) === applicationId
    && (Number(clubId) === 0 || Number(application.clubId) === Number(clubId))
    ? application : null;
  const linkedId = activityId ?? plan?.activityId;
  if (!linkedId) return { plan };

  const activity = await request(`/api/activities/${linkedId}`);
  if (!activity || Number(activity.id) !== Number(linkedId)) return { plan };
  const sameReservation = activity.fundingReservationId?.toLowerCase() === row.id.toLowerCase();
  const sameClub = Number(activity.clubId) === Number(clubId);
  if (!sameClub && !(Number(clubId) === 0 && sameReservation)) return { plan };
  // The same plan can have separate reservations after a correction. Only follow
  // a discovered link if the activity actually uses this allocation.
  if (!activityId && !sameReservation) return { plan };

  const metadata = {
    id: activity.id,
    title: activity.title?.trim(),
    status: activity.status?.toUpperCase(),
    phase: activity.timeline?.status,
    publicationStatus: activity.publicationStatus,
    start: Date.parse(activity.startTimeUtc),
    end: Date.parse(activity.endTimeUtc),
  };
  const closing = metadata.status === 'COMPLETED' && row.status !== 'SETTLED'
    ? await request(`/api/activities/${activity.id}/closing-report`)
    : null;
  return {
    plan,
    activity: metadata,
    closingApproved: closing?.available === true
      ? ['APPROVED', 'FINALIZED'].includes(closing.report?.status)
      : undefined,
  };
}

export function fundingActivityStatus(row, metadata, now = Date.now()) {
  if (row.status === 'SETTLED' || metadata?.closingApproved === true) return ['Đã nghiệm thu', 'green'];
  if (metadata === undefined) return ['Đang tải trạng thái…', 'neutral'];
  const { activity, plan, closingApproved } = metadata;
  switch (activity?.status) {
    case 'COMPLETED':
      return closingApproved === false ? ['Chờ nghiệm thu', 'orange'] : ['Chưa rõ nghiệm thu', 'neutral'];
    case 'CANCELLED':
      return ['Đã hủy', 'red'];
    case 'POSTPONED':
      return ['Đã hoãn', 'neutral'];
    case 'SCHEDULED':
      if (activity.publicationStatus === 'DRAFT') return ['Chưa công bố', 'neutral'];
      if (activity.phase === 'UPCOMING' || (!activity.phase && now < activity.start))
        return ['Sắp diễn ra', 'blue'];
      if (activity.phase === 'LIVE' || (!activity.phase && now < activity.end && now >= activity.start))
        return ['Đang hoạt động', 'blue'];
      if (activity.phase === 'COMPLETED' || (!activity.phase && now >= activity.end))
        return ['Đã qua lịch', 'neutral'];
      break;
  }
  if (applicationStates[plan?.status]) return [applicationStates[plan.status], 'neutral'];
  if (plan && !plan.activityId) return ['Chờ gắn hoạt động', 'neutral'];
  return ['Chưa rõ trạng thái', 'neutral'];
}
