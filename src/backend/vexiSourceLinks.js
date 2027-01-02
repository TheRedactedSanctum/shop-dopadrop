// Server-only citation overlay. Original archive, grades, order and reward IDs are immutable.
const sources = new Map();
function add(ids, sourceTitle, sourceUrl) {
  const reference = Object.freeze({sourceTitle, sourceUrl});
  for (const id of ids) sources.set(id, reference);
}
add([
  "SYMPHONY-141A10D2A82948EAC309462E",
  "SYMPHONY-8D7FF12EA37C85315DBE7DBC",
  "SYMPHONY-03842D2DE2D4FB7FD2E9C6C6",
  "SYMPHONY-17F26BC393F0AA864648AD88"
], "NASA ISTP: Some Interesting Facts about the Sun", "https://pwg.gsfc.nasa.gov/istp/outreach/workshop/thompson/facts.html");
add([
  "SYMPHONY-2F539869B3DE80722D5EF89A",
  "SYMPHONY-68AC520E7C6F8FC001CA03ED",
  "SYMPHONY-728473FC6B348E5738C84754",
  "SYMPHONY-ACA77E90691E1A990DAD3B30"
], "NASA Science: Tidal Locking", "https://science.nasa.gov/moon/tidal-locking/");
add([
  "SYMPHONY-6D1143634061BEB2A4A8E7D9",
  "SYMPHONY-876AFBE71921028DF38D33B5",
  "SYMPHONY-F937C73F481425C839C85F23",
  "SYMPHONY-6E1CA206AC370DC88669CA68",
  "SYMPHONY-F249BCAD4FBD5974FF545689",
  "SYMPHONY-88C9E85B6D265554D670CB9B"
], "MIT News: Music in the brain (2015)", "https://news.mit.edu/2015/neural-population-music-brain-1216");
add([
  "SYMPHONY-91792324C31853A066A5BC1E",
  "SYMPHONY-404EB52AF6B5DD4B3B015285",
  "SYMPHONY-4E803503183DD86D69FFF23B",
  "SYMPHONY-A45ECAA625A3D4EEB658D75B",
  "SYMPHONY-0B2BDBD4179701167EFF7CAD",
  "SYMPHONY-ABAD667EC7104FCB1A650EE7",
  "SYMPHONY-A5B14C7F1D11D3FFE6D71385"
], "Barratt et al. (2017): Sensory determinants of the autonomous sensory meridian response (ASMR): understanding the triggers", "https://pmc.ncbi.nlm.nih.gov/articles/PMC5633022/");
add([
  "SYMPHONY-B4C084CB84CD2141ED3CF9E1",
  "SYMPHONY-EDB95CF9BB73A8A96EF43A92"
], "Gino & Flynn (2011): Give them what they want: The benefits of explicitness in gift exchange", "https://doi.org/10.1016/j.jesp.2011.03.015");
export function linkedReference(f) {
  if (f?.reviewStatus !== 'archive_reference_unlinked' || f.sourceUrl !== '' ||
      f.eligible !== false || f.lane !== 'learn') return null;
  return sources.get(f.id) || null;
}
