export function mapQuest(row) {
  return {
    ...row,
    id: String(row.id),
    name: row.title,
    season: row.semesterCode,
    reward: row.rewardXp,
    target: row.targetParticipants,
    joined: row.joinedCount,
    completed: row.completedCount,
    criteria: row.criteria,
    version: row.version,
  };
}

export function questPayload(form, original, semester) {
  const payload = {
    title: form.name,
    description: form.description,
    category: form.category,
    kind: form.kind,
    scope: form.scope,
    targetParticipants: Number(form.target),
    icon: form.icon || 'sparkles',
    status: original.id ? original.status : 'draft',
    ...(original.id ? { expectedVersion: original.version } : { rewardXp: 0 }),
  };
  // Joined criteria, semester and deadline are frozen on the server.
  if (!original.joined)
    Object.assign(payload, {
      semesterCode: semester,
      deadline: form.deadline,
      ...(form.criteria ? { criteria: form.criteria } : {}),
    });
  return payload;
}

const questLabels = {
  Community: 'Cộng đồng', Entrepreneurship: 'Khởi nghiệp', Research: 'Nghiên cứu',
  CultureSports: 'Văn hóa và thể thao', Global: 'Quốc tế', Academic: 'Học tập',
  Individual: 'Cá nhân', Group: 'Theo nhóm', Campaign: 'Chiến dịch',
};
export const questLabel = (value) => Object.hasOwn(questLabels, value) ? questLabels[value] : value;
