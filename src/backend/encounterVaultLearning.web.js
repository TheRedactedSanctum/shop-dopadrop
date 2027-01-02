import { webMethod, Permissions } from 'wix-web-module';
// Legacy client endpoints deliberately return no facts, topics, counts or references.
// The 914-record collection remains server-side. Vexi delivery is handled by the
// Collective's protected service, never by a member-supplied actor or API flag.
const locked=()=>({available:false,reason:'VEXI_ONLY'});
export const browseFactVaultLearning = webMethod(Permissions.SiteMember, async ()=>locked());
export const readFactVaultLearning = webMethod(Permissions.SiteMember, async ()=>locked());
