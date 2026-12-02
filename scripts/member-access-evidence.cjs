'use strict';
const fs = require('node:fs');
const pages = Object.freeze({
    '/account-settings': 'account-form',
    '/my-orders': 'orders-history-or-empty',
    '/my-rewards': 'loyalty-panel-or-empty',
    '/notifications': 'notifications-list-or-empty'
});
const roles = Object.freeze(['visitor', 'member', 'admin']);
const scenarios = Object.freeze(['direct', 'refresh', 'navigation']);
const required = roles.flatMap(role => Object.keys(pages).flatMap(route =>
    scenarios.map(scenario => ({ role, route, scenario }))));
const key = ({ role, route, scenario }) => `${role}:${route}:${scenario}`;

// This checks operator-entered observations, not Wix authorization itself.
function validateObservation(row) {
    const errors = [];
    if (!row || typeof row !== 'object') return ['missing observation'];
    const { role, route, scenario } = row;
    if (!roles.includes(role) || !Object.hasOwn(pages, route) || !scenarios.includes(scenario)) return ['unknown role, route or scenario'];
    if (row.state !== 'observed') return ['not observed'];
    if (row.settled !== true) errors.push('page did not settle');
    if (row.foreignDataVisible !== false) errors.push('cross-account data exposure not ruled out');
    if (row.businessDataChanged !== false) errors.push('business data changed or not checked');
    if (role === 'visitor') {
        if (row.authenticated !== false) errors.push('visitor session not signed out');
        const allowedOutcomes = scenario === 'navigation' ? ['login-gate', 'access-denied', 'entry-hidden'] : ['login-gate', 'access-denied'];
        if (!allowedOutcomes.includes(row.outcome)) errors.push('private route not securely gated');
        if (row.privateDataVisible !== false) errors.push('visitor private data exposure not ruled out');
    } else {
        if (row.authenticated !== true) errors.push('missing storefront authentication');
        if (role === 'member' && (row.activeMember !== true || row.customRoleCount !== 0 || row.adminPrivilege !== false)) errors.push('not a verified ordinary active member');
        if (role === 'admin' && row.adminPrivilege !== true) errors.push('administrator status not verified');
        if (row.outcome !== pages[route]) errors.push('expected native content/empty state missing');
        if (row.repeatLogin !== false) errors.push('repeated login prompt or not checked');
        if (row.ownScopeConfirmed !== true) errors.push('own-account scope not established');
    }
    return errors;
}

function validateReport(report) {
    const errors = [];
    if (!report || typeof report !== 'object') return { complete: false, errors: ['missing report'], passed: 0, total: required.length };
    if (!['simulation', 'wix-preview', 'wix-live'].includes(report.environment)) errors.push('invalid environment');
    if (report.environment !== 'simulation') {
        if (typeof report.checkedAt !== 'string' || !Number.isFinite(Date.parse(report.checkedAt))) errors.push('missing observation timestamp');
        if (typeof report.siteRevision !== 'string' || !report.siteRevision.trim()) errors.push('missing site revision/identifier');
    }
    const rows = new Map();
    const allowed = new Set(required.map(key));
    for (const row of Array.isArray(report.observations) ? report.observations : []) {
        if (!row || typeof row !== 'object' || !allowed.has(key(row))) { errors.push('unexpected observation'); continue; }
        const id = key(row);
        if (rows.has(id)) errors.push(`duplicate observation: ${id}`);
        rows.set(id, row);
    }
    let passed = 0;
    for (const entry of required) {
        const id = key(entry);
        const row = rows.get(id);
        const problems = validateObservation(row);
        if (row && report.environment !== 'simulation' && (typeof row.evidenceRef !== 'string' || !row.evidenceRef.trim())) problems.push('missing redacted evidence reference');
        if (problems.length) errors.push(...problems.map(problem => `${id}: ${problem}`));
        else passed++;
    }
    // These are additional operator checks, never inferred from an empty page.
    const extras = ['permissionsReloaded', 'logoutBackNavigationSafe', 'twoTestAccountsIsolated', 'unrelatedPermissionsUnchanged', 'noOrdersOrRewardsIssued'];
    for (const field of extras) if (report[field] !== true) errors.push(`not confirmed: ${field}`);
    return { complete: errors.length === 0, errors, passed, total: required.length, environment: report.environment,
        // Even a complete live report is operator-attested; the script cannot authenticate its provenance.
        operatorAttestedLive: errors.length === 0 && report.environment === 'wix-live' };
}
module.exports = { pages, roles, scenarios, required, validateObservation, validateReport };
if (require.main === module) {
    try {
        const report = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
        const result = validateReport(report);
        console.log(JSON.stringify(result, null, 2));
        console.log('Offline evidence validation only; no connection to Wix and no independent authentication of observations.');
        process.exitCode = result.complete ? 0 : 1;
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
