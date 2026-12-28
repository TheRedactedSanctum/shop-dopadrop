import wixWindowFrontend from 'wix-window-frontend';
import { local } from 'wix-storage-frontend';

// Opening the existing welcome popup manually also counts as an impression.
// Preserve the popup's form, close controls and existing manual links.
$w.onReady(function () {
    if (wixWindowFrontend.rendering.env !== 'browser') return;
    try { local.setItem('dopaWelcomeBonusSeen:v1', 'seen'); }
    catch (_) { /* Manual opening still works if storage is unavailable. */ }
});
