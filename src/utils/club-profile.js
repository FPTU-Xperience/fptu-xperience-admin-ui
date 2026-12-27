// GetClubById returns the complete membership list for CTSV, including pending requests.
// Keep the directory's approved-only definition. Never infer a total from a search result.
export function profileMemberCount(profile) {
  if (Number.isInteger(profile.memberCount)) return profile.memberCount;
  if (
    !Array.isArray(profile.members) ||
    !profile.members.every((row) => typeof row?.status === 'string')
  )
    return null;
  return profile.members.filter((row) => row.status.toUpperCase() === 'APPROVED').length;
}

export function profileLeader(profile) {
  const active = Array.isArray(profile.managers)
    ? profile.managers.filter((row) => row.isActive === true)
    : [];
  return active.length === 1 ? active[0].managerName?.trim() : null;
}
