import { createHash } from 'crypto';
import { HUNT_ROUTE } from './rabbitContent';

export const DECOY_LEDGER_COLLECTION = 'DopaDecoyPresses';
export const DECOY_SCHEMA_VERSION = 1;
export const DECOY_PRESS_ROUTES = Object.freeze([...new Set(HUNT_ROUTE)]);
export const DECOY_PRESS_SLOTS = Object.freeze(DECOY_PRESS_ROUTES.flatMap((route,index) =>
    Array.from({length: index === 0 ? 4 : 2}, (_,offset) =>
        Object.freeze({route,decoyId:'D'+String(index === 0 ? offset+1 : index*2+3+offset).padStart(2,'0')}))));
if(DECOY_PRESS_ROUTES[0] !== '/' || DECOY_PRESS_SLOTS.length !== 50 ||
   new Set(DECOY_PRESS_SLOTS.map(slot=>slot.decoyId)).size !== 50) throw new Error('GEM_REGISTRY_INVALID');

export function mysteryGemSlot(decoyId, route) {
    return DECOY_PRESS_SLOTS.find(slot=>slot.decoyId===decoyId && slot.route===route) || null;
}

function recordId(memberId, subject) {
    return createHash('sha256').update(JSON.stringify([memberId,subject])).digest('hex').slice(0,32);
}
export function pressReceiptId(memberId, decoyId) { return recordId(memberId,'decoy:'+decoyId); }
export function completionReceiptId(memberId) { return recordId(memberId,'decoy:completion'); }

function definedMember(memberId) {
    if(typeof memberId!=='string' || !memberId.trim()) throw new Error('MEMBER_LOGIN_REQUIRED');
}
function matches(row, expected) {
    return !!row && row._id===expected._id && row.memberId===expected.memberId &&
        row.recordType===expected.recordType && row.schemaVersion===expected.schemaVersion &&
        (expected.recordType==='completion' || (row.route===expected.route && row.decoyId===expected.decoyId));
}
async function insertExactlyOnce(store, row) {
    try { await store.insert(row); }
    catch(error) {
        const existing=await store.get(row._id);
        if(!matches(existing,row)) throw error;
    }
}

function validPresses(rows, memberId) {
    const valid = new Set();
    for (const row of Array.isArray(rows) ? rows : []) {
        const expected = mysteryGemSlot(row?.decoyId, row?.route);
        if (expected && matches(row, {
            _id: pressReceiptId(memberId, expected.decoyId), memberId, recordType: 'press', ...expected,
            schemaVersion: DECOY_SCHEMA_VERSION
        })) valid.add(row.decoyId);
    }
    return valid;
}

// A reveal is read-only, requires the deterministic committed completion record
// and all 50 distinct, correctly attributed canonical press receipts.
export async function hasMysteryGemCompletion(store, memberId) {
    definedMember(memberId);
    const expected = {_id: completionReceiptId(memberId), memberId, recordType: 'completion',
        schemaVersion: DECOY_SCHEMA_VERSION};
    if (!matches(await store.get(expected._id), expected)) return false;
    return validPresses(await store.listPresses(memberId), memberId).size === DECOY_PRESS_SLOTS.length;
}

// This API never changes genuine discoveries, role, points, XP, or other member data.
// An incomplete set or repeated press is intentionally indistinguishable to clients.
export async function recordMysteryGem(store, {memberId,decoyId,route,now=new Date()}) {
    definedMember(memberId);
    const slot=mysteryGemSlot(decoyId,route);
    if(!slot) throw new Error('GEM_UNAVAILABLE');
    if(!(await store.isRouteAvailable(memberId,route))) throw new Error('GEM_UNAVAILABLE');
    await insertExactlyOnce(store,{
        _id:pressReceiptId(memberId,decoyId),memberId,recordType:'press',decoyId,route,
        schemaVersion:DECOY_SCHEMA_VERSION,recordedAt:now
    });
    if (validPresses(await store.listPresses(memberId), memberId).size === DECOY_PRESS_SLOTS.length) {
        await insertExactlyOnce(store,{
            _id:completionReceiptId(memberId),memberId,recordType:'completion',
            schemaVersion:DECOY_SCHEMA_VERSION,recordedAt:now
        });
    }
    return {ok:true};
}
