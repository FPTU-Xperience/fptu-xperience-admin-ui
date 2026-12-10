const targets = new Map([
    ['roster', '/ctsv/semesters?view=students'],
    ['affairs-club-reports', '/ctsv/clubs?view=reports'],
    ['affairs-club-requests', '/ctsv/clubs?view=requests'],
    ['affairs-activities', '/ctsv/activities?view=club'],
    ['affairs-bookings', '/ctsv/activities?view=bookings'],
    ['affairs-quests', '/ctsv/activities?view=quests'],
    ['affairs-rewards', '/ctsv/activities?view=rewards'],
    ['affairs-declarations', '/ctsv/declarations'],
    ['affairs-policies', '/ctsv/policies?view=effective'],
    ['affairs-kpi', '/ctsv/monitoring?view=club-kpi'],
    ['affairs-reconcile', '/ctsv/monitoring?view=reconciliation'],
    ['admin-accounts', '/admin/accounts'],
    ['admin-audit', '/admin/audit'],
    ['admin-config', '/admin/configuration?view=platform'],
    ['admin-operations', '/admin/operations'],
]);

const screens = new Map([
    ['/ctsv/semesters', 'school-terms'],
    ['/ctsv/clubs', 'school-clubs'],
    ['/ctsv/activities', 'school-activities'],
    ['/ctsv/declarations', 'school-experience'],
    ['/ctsv/policies', 'school-policies'],
    ['/ctsv/monitoring', 'school-monitoring'],
    ['/admin/accounts', 'system-accounts'],
    ['/admin/audit', 'system-audit'],
    ['/admin/configuration', 'system-configuration'],
    ['/admin/operations', 'system-operations'],
]);

export function askAdminHelp(api, pathname, question, signal) {
    if (signal.aborted) return;
    return api.request('/api/help/chat', {
        method: 'POST',
        body: { app: 'admin', screen: screens.get(pathname) || 'home', ...question },
    });
}

export function resolveAdminHelpTarget(admin, button) {
    const path = targets.get(button.targetKey);
    return path?.startsWith(admin ? '/admin/' : '/ctsv/') ? path : null;
}
