import { webMethod, Permissions } from 'wix-web-module';
import wixData from 'wix-data';
import { currentMember } from 'wix-members-backend';
import { publicState } from './rabbitCore';
import { verifiedPrestigeEndings } from './rabbitPrestigeCycles';
import { chronicleClosed, chronicleView, readChronicleReceipt, readChronicleContent, isCommittedChronicleReceipt, readChronicleQaGrant } from './rabbitChronicle';

const READ = { suppressAuth: true, consistentRead: true };

// No cache opt-in, no write endpoint, no request-supplied member or prestige count.
export const getMyChronicle = webMethod(Permissions.SiteMember, async (request = {}) => {
    const result = await currentMember.getMember({ fieldsets: ['FULL'] });
    const member = result?.member || result;
    const id = member?._id || member?.id;
    if (!id) return chronicleClosed('signed-out');
    let receipt;
    try { receipt = await readChronicleReceipt(wixData, id); }
    catch (error) { console.error('Chronicle receipt lookup unavailable', error?.code || 'UNKNOWN'); return chronicleClosed('unavailable'); }
    // Every protected chapter and appendix request runs through this check.
    // If a valid receipt is found, current-run discoveries can be zero.
    let qaGrant = null;
    if (!isCommittedChronicleReceipt(receipt, id)) {
        try { qaGrant = await readChronicleQaGrant(wixData, member); }
        catch (error) { console.error('Chronicle QA lookup unavailable', error?.code || 'UNKNOWN'); }
    }
    if (isCommittedChronicleReceipt(receipt, id) || qaGrant) {
        try {
            const content = await readChronicleContent(wixData, receipt, id, new Date(), qaGrant, member);
            // Earned later endings augment the original immutable first receipt in
            // this response only; QA never gets this history and no receipt is rewritten.
            let viewReceipt=receipt;
            if(request?.kind==='endings'&&isCommittedChronicleReceipt(receipt,id)){
                const current=await wixData.query('RabbitHuntMembers').eq('_id',id).limit(1).find(READ);
                const history=verifiedPrestigeEndings(current.items?.[0],receipt);
                viewReceipt={...receipt,endingHistory:[...new Set([...(receipt.endingHistory||[]),...history])]};
            }
            return chronicleView(viewReceipt, id, request, {}, new Date(), content, qaGrant, member);
        } catch (error) {
            console.error('Chronicle private content unavailable', error?.code || 'UNKNOWN');
            return chronicleClosed('unavailable');
        }
    }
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
