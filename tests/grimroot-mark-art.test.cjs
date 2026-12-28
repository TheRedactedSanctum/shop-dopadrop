const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('all Home discovery images are eager and preserve exact distinct art markup',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../src/public/shop-dopadrop-home-current.html'),'utf8'),docs=fs.readFileSync(path.resolve(__dirname,'../docs/index.html'),'utf8');
 assert.equal(source,docs);
 const marks=[...source.matchAll(/<div class="float-piece" data-rabbit-id="([1-4])"[^>]*><img([^>]*)>/g)];
 assert.equal(marks.length,4);assert.deepEqual(marks.map(x=>Number(x[1])).sort(),[1,2,3,4]);
 for(const mark of marks){assert.match(mark[2],/loading="eager"/);assert.match(mark[2],/src="https:\/\/static\.wixstatic\.com\/media\/60e4fe_/);}
 const css=fs.readFileSync(path.resolve(__dirname,'../src/styles/global.css'),'utf8');
 for(let id=5;id<=50;id++)assert.match(css,new RegExp('\\.dopa-discovery-'+id+' \\{ --rabbit-art:url\\("https://static\\.wixstatic\\.com/media/'));
 assert.match(css,/\.dopa-discovery \.button__label/);assert.match(css,/\.dopa-discovery-decoy-1/);assert.match(css,/\.dopa-discovery-decoy-2/);
});