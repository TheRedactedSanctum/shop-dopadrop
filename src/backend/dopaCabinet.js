// A read-only view of the current member's verified unlock receipts.
// No public registry, locked names, member IDs or write methods in the view.
export function cabinetForMember(memberId, receipts, registry) {
    const items = new Map();
    if (!memberId || !Array.isArray(receipts)) return null;
    const definitions = new Map(registry.filter(item =>
        (item.kind === 'title' || item.kind === 'badge') && item.status === 'active'
    ).map(item => [item.id, item]));
    for (const receipt of receipts) {
        if (receipt?.memberId !== memberId || receipt.recordType !== 'unlock') return null;
        const entry = definitions.get(receipt.achievementId);
        if (!entry || items.has(entry.id)) continue;
        const when = receipt.recordedAt ? new Date(receipt.recordedAt) : null;
        items.set(entry.id, {
            name: entry.displayName, kind: entry.kind, rarity: entry.rarity,
            recordedAt: when && Number.isFinite(when.getTime()) ? when.toISOString() : null
        });
    }
    return [...items.values()].sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || ''));
}
