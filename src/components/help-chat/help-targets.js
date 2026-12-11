import { navigationItemFor } from '../../routes/navigation.js';

const targets = new Map([
    ['affairs-work', '/ctsv/work?view=actionable'],
    ['affairs-work-overview', '/ctsv/work?view=overview'],
    ['affairs-periods', '/ctsv/semesters?view=periods'],
    ['affairs-deadlines', '/ctsv/semesters?view=deadlines'],
    ['affairs-rollover', '/ctsv/semesters?view=rollover'],
    ['affairs-registry', '/ctsv/clubs?view=registry'],
    ['affairs-leadership', '/ctsv/clubs?view=leadership'],
    ['affairs-xp-budget', '/ctsv/clubs?view=bonus'],
    ['affairs-vnd', '/ctsv/clubs?view=finance'],
    ['affairs-campus-events', '/ctsv/activities?view=school'],
    ['affairs-campus-maps', '/ctsv/activities?view=campus-maps'],
    ['affairs-engagement', '/ctsv/monitoring?view=engagement'],
    ['affairs-anomalies', '/ctsv/monitoring?view=anomalies'],
    ['affairs-policy-history', '/ctsv/policies?view=history'],
    ['admin-identity', '/admin/configuration?view=identity'],
    ['admin-timetable', '/admin/configuration?view=timetable'],
    ['admin-campus-map', '/admin/configuration?view=campus-maps'],
    ['admin-verifiers', '/admin/configuration?view=verifiers'],
    ['roster', '/ctsv/semesters?view=students'],
    ['affairs-club-reports', '/ctsv/clubs?view=reports'],
    ['affairs-club-requests', '/ctsv/clubs?view=requests&type=formation'],
    ['affairs-governance', '/ctsv/clubs?view=requests&type=disband'],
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
    ['/ctsv/work', 'school-work'],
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

const clubDetailViews = new Map([
    ['overview', 'registry'], ['members', 'registry'], ['reports', 'reports'],
    ['activities', 'registry'], ['requests', 'requests-governance'], ['leadership', 'leadership'],
    ['raw-funding', 'bonus'], ['continuity', 'leadership'],
]);

export function askAdminHelp(api, location, question, signal) {
    if (signal.aborted) return;
    const params = new URLSearchParams(location.search);
    const view = params.get('view');
    const navigationItem = navigationItemFor(location.pathname, location.state);
    const path = navigationItem?.path;
    const views = navigationItem?.tabs ?? [];
    let currentView = views.find(tab => tab.id === view)?.id ?? views[0]?.id ?? null;
    if (location.pathname === '/ctsv/clubs' && view === 'requests' && params.get('type') !== 'formation') {
        currentView = 'requests-governance';
    } else if (location.pathname.startsWith('/ctsv/reports/')) {
        currentView = path === '/ctsv/clubs' ? 'reports' : 'club';
    } else if (location.pathname.startsWith('/ctsv/clubs/')) {
        currentView = clubDetailViews.get(view) ?? 'registry';
    }
    return api.request('/api/help/chat', {
        method: 'POST',
        signal,
        body: { ...question, app: 'admin', screen: screens.get(path) || 'home',
            screenContext: { tab: currentView } },
    });
}

export function resolveAdminHelpTarget(admin, button) {
    const path = targets.get(button.targetKey);
    return path?.startsWith(admin ? '/admin/' : '/ctsv/') ? path : null;
}
