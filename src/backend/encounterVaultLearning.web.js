import { webMethod, Permissions } from 'wix-web-module';
import { browseVaultLearning, readVaultLearning } from './encounterVaultLearning';
// Independent learning-only routes. No member input/identity, storage, side effect,
// encounter code, reward claim or progression data is read or modified.
export const browseFactVaultLearning = webMethod(Permissions.SiteMember, async (request={})=>browseVaultLearning(request));
export const readFactVaultLearning = webMethod(Permissions.SiteMember, async (id)=>readVaultLearning(id));
