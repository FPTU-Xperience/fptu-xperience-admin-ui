// The settings form submits every section, including fields hidden on the current tab.
export function validSettings(value) {
  return Boolean(
    value &&
    typeof value.googleDomain === 'string' &&
    value.googleDomain.trim() &&
    Object.hasOwn(value, 'timetableUrl') &&
    (value.timetableUrl === null || typeof value.timetableUrl === 'string') &&
    typeof value.emailNotifications === 'boolean' &&
    typeof value.inAppNotifications === 'boolean' &&
    ['daily', 'weekly', 'off'].includes(value.digest) &&
    Number.isInteger(value.rateLimit) &&
    Number.isInteger(value.retention),
  );
}
