import { bindRabbitDiscovery } from 'public/rabbitDiscovery';

$w.onReady(() => bindRabbitDiscovery($w));
const policyRows = [
  {
    "_id": "delivery",
    "title": "Free shipping on orders $60 and over",
    "body": "<p>We ship Australia-wide. Standard shipping is free on orders of $60 AUD or more. Orders below $60 AUD have a $7.95 AUD standard shipping charge, shown at checkout.</p><p>Delivery estimates depend on the item, supplier and destination. We will not knowingly accept payment if we cannot reasonably supply the item within the agreed time or, if none is agreed, a reasonable time.</p><p>These are estimates, not guarantees. Delays can happen because of couriers, customs, weather or supplier stock.</p>"
  },
  {
    "_id": "supplier",
    "title": "Supplier-direct delivery",
    "body": "<p>Shop-DopaDrop is a dropshipping store. Your order is sent directly from one of our suppliers to you. Items in one order may arrive in separate parcels, and parcels may come from different locations.</p><p>Our Privacy Policy explains how your delivery details are shared with our suppliers.</p>"
  },
  {
    "_id": "tracking",
    "title": "Tracking your order",
    "body": "<p>You will receive a tracking link by email once your order ships. If your order arrives in separate parcels, check the tracking information for each shipment.</p><p>If your parcel has not arrived within the estimated delivery period, or tracking shows a delivery problem, contact us with your order information. Supplier or courier issues do not remove our obligations under the ACL. If we cannot supply within the agreed or a reasonable time, we will offer an appropriate solution, which may include a refund.</p>"
  },
  {
    "_id": "address",
    "title": "Your delivery address",
    "body": "<p>Please make sure your delivery address is correct. Contact us as soon as possible if you notice an error. We cannot redirect an order once it has shipped.</p><p>If an order is returned because of an incorrect or incomplete address, we may need to charge for reshipping.</p>"
  },
  {
    "_id": "cancellations",
    "title": "Cancelling an order",
    "body": "<p>Email us as soon as possible with your order number. We can cancel your order for a full refund if it has not been dispatched by the supplier. Once it has shipped, our standard returns rules apply.</p>"
  },
  {
    "_id": "issues",
    "title": "Something wrong with your delivery?",
    "body": "<p>For a damaged, faulty or wrong item, contact us with proof of purchase and a description. A photo is optional. We will replace the item or refund you in line with our returns policy and your rights under the Australian Consumer Law.</p><p>There is no fixed 14-day cut-off for consumer guarantee claims.</p><p>Nothing in this Shipping Policy limits any rights or remedies available under the Australian Consumer Law. See our Terms &amp; Conditions and returns policy for further information.</p>"
  },
  {
    "_id": "contact",
    "title": "Contact us",
    "body": "<p>Email: <a href=\"mailto:dropusaline.shopdopadrop@gmail.com\">dropusaline.shopdopadrop@gmail.com</a></p><p>We aim to reply within 1 to 2 business days, Monday to Friday.</p><p>Shop-DopaDrop is operated by ALCHEMISE! COLLECTIVE (ABN 87 347 622 791), a sole-trader business.</p><p>Last updated: 29 December 2026.</p>"
  }
];
$w.onReady(function () {
    $w('Text').forEach(element => {
        if ((element.html || '').includes('<h1') && (element.text || '').trim() === 'Shipping Policy') {
            element.html = '<h1 style="color:#f5ff37;font-size:54px;line-height:1.1;font-weight:800">Shipping Policy</h1><p style="color:#ff37bb;font-size:19px;line-height:1.5">Free standard shipping Australia-wide on orders $60 AUD and over.</p>';
        }
    });
    const repeater = $w('#repeater2');
    function paintItem($item, itemData) {
        $item('#text83').html = '<h2 style="color:#ff37bb;font-size:28px;line-height:1.2;font-weight:700">' + itemData.title + '</h2>';
        $item('#text82').html = itemData.body.replace(/<(p|li)(>)/g, '<$1 style="color:#f4f4ef;font-size:18px;line-height:1.65">');
    }
    repeater.onItemReady(paintItem);
    repeater.data = policyRows;
    repeater.forEachItem(paintItem);
});
