import { bindRabbitDiscovery } from 'public/rabbitDiscovery';

$w.onReady(() => bindRabbitDiscovery($w));
const policyRows = [
  {
    "_id": "returns",
    "title": "Something not right? We'll fix it.",
    "body": "<p>Nothing in this policy excludes or limits your rights under the Australian Consumer Law (ACL). We remain your point of contact even for supplier-direct deliveries.</p><p><strong>Change of mind</strong></p><p>We don't accept returns for change of mind. This does not apply to your ACL consumer guarantee rights, including opened items. Please check descriptions before ordering; if unsure, contact us.</p><p><strong>Damaged or faulty items</strong></p><p>If your item is faulty, unsafe, damaged, wrong, misdescribed or otherwise fails a consumer guarantee, contact us. For a major failure you can choose a refund or replacement, or keep the goods and claim compensation for reduced value where applicable. For a minor failure we may repair the item free of charge; further remedies may be available if the problem is not remedied within a reasonable time. You may also be entitled to compensation for reasonably foreseeable loss or damage.</p><p>To lodge a claim:</p><ol><li>Contact us about the problem. Consumer guarantees apply for a reasonable time depending on the product and circumstances; there is no fixed 14-day cut-off.</li><li>Include your order number or other proof of purchase and a description. A photo may help but is optional. Original packaging is not required.</li><li>We cover reasonable return costs when a consumer guarantee failure is confirmed. Contact us to arrange appropriate return of heavy or difficult-to-return goods.</li></ol><p><strong>Wrong item received</strong></p><p>If we or our supplier sends a wrong product, contact us for the appropriate ACL remedy and reasonable return costs. Contact us with your order number or other proof of purchase and a description.</p>"
  },
  {
    "_id": "refunds",
    "title": "Refunds",
    "body": "<p>We arrange approved refunds promptly using the original payment method unless we agree otherwise with you. Your bank or payment provider may affect when the refund appears.</p><p>If we cannot supply your order within the agreed or a reasonable time, we will offer an appropriate solution. Nothing in this policy limits ACL remedies.</p>"
  },
  {
    "_id": "contact",
    "title": "Still have questions?",
    "body": "<p>We're a small operation and we genuinely care about getting things right.</p><p>Email: <a href=\"mailto:dropusaline.shopdopadrop@gmail.com\">dropusaline.shopdopadrop@gmail.com</a></p><p>We aim to respond within 1–2 business days, Monday to Friday.</p><p>Shop-DopaDrop is operated by ALCHEMISE! COLLECTIVE (ABN 87 347 622 791), a sole-trader business.<br>Last updated: 29 December 2026.</p>"
  }
];
$w.onReady(function () {
 const texts = $w('Text');
 const heading = texts.find(el => /<h1[ >]/i.test(el.html || '') && (el.text || '').includes('Refund'));
 const title = texts.find(el => (el.text || '').trim() === 'A Legal Disclaimer');
 const body = texts.find(el => (el.text || '').startsWith('The explanations and information provided on this page'));
 if(heading) heading.html = '<h1 style="color:#f5ff37;font-size:48px;line-height:1.15;font-weight:800">Returns &amp; Refunds</h1>';
 if(!title || !body) return;
 const titleId = '#' + title.id; const bodyId = '#' + body.id;
 const repeater = $w('Repeater')[0];
 function paintItem($item, row) {
  $item(titleId).html = '<h2 style="color:#ff37bb;font-size:28px;line-height:1.2;font-weight:700">'+row.title+'</h2>';
  $item(bodyId).html = row.body.replace(/<(p|li)(>)/g, '<$1 style="color:#f4f4ef;font-size:18px;line-height:1.65">');
 }
 repeater.onItemReady(paintItem); repeater.data = policyRows; repeater.forEachItem(paintItem);
});
