const test=require('node:test'), assert=require('node:assert/strict');
const {LEARNING_FACTS}=require('../src/backend/encounterVaultLearningData.js');
const {readVaultLearning}=require('../src/backend/encounterVaultLearning.js');
const {linkedReference}=require('../src/backend/vexiSourceLinks.js');

const expected = new Map();
for (const index of [557,634,635,636]) expected.set(index, 'https://pwg.gsfc.nasa.gov/istp/outreach/workshop/thompson/facts.html');
for (const index of [638,639,640,641]) expected.set(index, 'https://science.nasa.gov/moon/tidal-locking/');
for (const index of [864,865,866,867,868,904]) expected.set(index, 'https://news.mit.edu/2015/neural-population-music-brain-1216');
for (const index of [858,859,860,861,862,863,679]) expected.set(index, 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5633022/');
for (const index of [783,787]) expected.set(index, 'https://doi.org/10.1016/j.jesp.2011.03.015');
test('only matched archive notes gain links, without changing the originals or source grade', () => {
  let linked = 0;
  LEARNING_FACTS.forEach((raw, index) => {
    const f = readVaultLearning(raw.id);
    assert.equal(f.sourceUrl, expected.get(index) || raw.sourceUrl);
    if (f.sourceUrl) linked++;
    if (!expected.has(index)) return assert.equal(f.sourceTitle, raw.sourceTitle);
    assert.equal(raw.sourceUrl, '');
    assert.equal(raw.reviewStatus, 'archive_reference_unlinked');
    assert.match(f.sourceStatus, /Matched reference/);
    assert.ok(f.sourceTitle.length > 10);
    for (const patch of [{sourceUrl:'https://example.org/'},{eligible:true},{lane:'reward'},{reviewStatus:'archived_source_checked'}])
      assert.equal(linkedReference({...raw,...patch}), null);
  });
  assert.equal(linked, 590);
});
