export const normalizeRoomCode = (code) => code.trim().toUpperCase();

const sameName = (first, second) => first?.toUpperCase() === second?.toUpperCase();

export function indexRoomCodes(venues) {
  return new Map(venues.map((venue) => [normalizeRoomCode(venue.code), venue]));
}

export function roomLocationConflict(room, destination, index) {
  const code = normalizeRoomCode(room.code);
  const venue = index.get(code);
  if (!venue) return '';
  if (sameName(venue.building, destination.building) && (sameName(venue.floor, destination.floor)
    || (Object.hasOwn(venue.planAreasByFloor ?? {}, destination.floor) && room.planArea))) return '';
  const location = [venue.building, venue.floor && `tầng ${venue.floor}`].filter(Boolean).join(' · ');
  return location
    ? `Mã ${code} đang dùng tại ${location}. Nhập mã khác hoặc bỏ qua vùng này.`
    : `Mã ${code} đã có trong danh mục nhưng chưa gắn tòa/tầng. Hãy chỉnh địa điểm đó hoặc dùng mã khác.`;
}

export function prepareRoomMapping(candidates, imported, destination, index) {
  const detected = candidates.filter((room) => normalizeRoomCode(room.code));
  const counts = new Map();
  for (const room of detected) {
    const code = normalizeRoomCode(room.code);
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  const importedCodes = new Set(imported.map((room) => normalizeRoomCode(room.code)));
  const candidateErrors = new Map();
  const byCode = new Map();
  for (const { candidateId, suggestedCode, suggestedName, ...room } of detected) {
    const code = normalizeRoomCode(room.code);
    const error = counts.get(code) > 1 ? `Mã ${code} xuất hiện ở nhiều vùng. Chỉ giữ mã này ở một vùng.`
      : importedCodes.has(code) ? '' : roomLocationConflict(room, destination, index);
    if (error) candidateErrors.set(candidateId, error);
    byCode.set(code, { ...room, code, name: room.name.trim() || (code === normalizeRoomCode(suggestedCode ?? '') && suggestedName) || `Phòng ${code}` });
  }
  const importErrors = [];
  for (const room of imported) {
    const error = roomLocationConflict(room, destination, index);
    if (error) importErrors.push(error);
    const code = normalizeRoomCode(room.code);
    byCode.set(code, { ...room, code });
  }
  return { candidateErrors, importErrors, rooms: [...byCode.values()] };
}

export function availableRoomSuggestions(candidates, imported, destination, index) {
  const used = new Set([...candidates, ...imported].map((room) => normalizeRoomCode(room.code)).filter(Boolean));
  const suggestions = new Map();
  for (const room of candidates) {
    const code = normalizeRoomCode(room.suggestedCode);
    if (!code || room.code.trim() || used.has(code) || roomLocationConflict({ ...room, code }, destination, index)) continue;
    used.add(code);
    suggestions.set(room.candidateId, code);
  }
  return suggestions;
}

export function describeRoomCodeConflict(issue) {
  const code = /^Room code (.+) (?:belongs to a different location|already exists)\.$/.exec(issue.message ?? '')?.[1];
  return code ? `Mã ${code} đã được dùng trong campus. Kiểm tra mã này trong danh mục rồi thử lại.`
    : 'Có mã phòng đã được dùng trong campus. Tải lại danh mục để kiểm tra mã trước khi lưu.';
}