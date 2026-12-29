import { bindFactVaultLearningPage } from 'public/factVaultLearningPage.js';
$w.onReady(()=>{
 const frame=$w('#factVaultLearningFrame');
 bindFactVaultLearningPage(frame);
 // Documented HtmlComponent HTTPS source; old hosted reader is no longer shown.
 frame.src='https://www.shop--dopadrop.com.au/_functions/collectiveConnectionFrame';
});
