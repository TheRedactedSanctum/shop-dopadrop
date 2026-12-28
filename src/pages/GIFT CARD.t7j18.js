// Discovery 48 moved to the non-purchasing trail; preserve this restricted store page.
$w.onReady(() => { try { $w('#rabbitDiscovery48').collapse(); } catch (_) {} });
$w.onReady(function () {
    const heading = $w('Text').find(element => /<h1[ >]/i.test(element.html || ''));
    if (heading) heading.html = '<h1>Gift a Little Dopamine</h1><p>Shop Gift Cards</p>';
});
