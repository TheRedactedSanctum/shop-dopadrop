import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';
import { currentMember } from 'wix-members-backend';
import { publicState } from './rabbitCore';
import { chronicleClosed, chronicleView, readChronicleReceipt } from './rabbitChronicle';

const READ = { suppressAuth: true, consistentRead: true };

// No cache opt-in, no write endpoint, no request-supplied member or prestige count.
export const getMyChronicle = webMethod(Permissions.SiteMember, async (request = {}) => {
    const member = await currentMember.getMember();
    const id = member?._id || member?.id || member?.member?._id || member?.member?.id;
    if (!id) return chronicleClosed('signed-out');
    let receipt;
    try { receipt = await readChronicleReceipt(wixData, id); }
    catch (error) { console.error('Chronicle receipt lookup unavailable', error?.code || 'UNKNOWN'); return chronicleClosed('unavailable'); }
    // Every protected chapter and appendix request runs through this check.
    // If a valid receipt is found, current-run discoveries can be zero.
    const view = chronicleView(receipt, id, request);
    if (view.unlocked) return view;
    try {
        const current = await wixData.query('RabbitHuntMembers').eq('_id', id).limit(1).find(READ);
        const item = current.items?.[0];
        if (!item || item.memberId !== id) return chronicleClosed();
        return chronicleClosed('locked', publicState(item));
    } catch (error) {
        console.error('Chronicle journey lookup unavailable', error?.code || 'UNKNOWN');
        return chronicleClosed();
    }
});
