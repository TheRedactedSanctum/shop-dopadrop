const normalise = text => String(text || '').replace(/[\s\u200b]+/g, ' ').trim();
const styled = html => html.replace(/<(p|li)>/g, '<$1 style="color:#f4f4ef;font-size:18px;line-height:1.65">').replace(/<h2>/g, '<h2 style="color:#ff37bb;font-size:28px;line-height:1.2;font-weight:700">');

export function applyPolicyText($w, rows) {
 const textElements = $w('Text');
 for (const row of rows) {
  const element = textElements.find(el => normalise(el.text).startsWith(normalise(row.starts)));
  if (element) element.html = styled(row.html);
 }
}

export function paintPolicyRepeater($w, {titleStarts,bodyStarts,rows}) {
 const texts=$w('Text');
 const title=texts.find(el=>normalise(el.text).startsWith(normalise(titleStarts)));
 const body=texts.find(el=>normalise(el.text).startsWith(normalise(bodyStarts)));
 const repeater=$w('Repeater')[0];
 if(!title||!body||!repeater)return false;
 const paint=($item,row)=>{
   $item('#'+title.id).html=styled('<h2>'+row.title+'</h2>');
   $item('#'+body.id).html=styled(row.body);
 };
 repeater.onItemReady(paint);
 repeater.data=rows;
 repeater.forEachItem(paint);
 return true;
}

export function repairPublicIdentity(element) {
 const text = normalise(element.text);
 if (text === 'Alchemise Collective Pty Ltd' || text === 'Alchemise Collective Pty Ltd Australia') {
   const original = String(element.html || '');
   if(original.includes('Alchemise Collective Pty Ltd'))element.html=original.replace(/Alchemise Collective Pty Ltd/g, 'ALCHEMISE! COLLECTIVE');
 }
 if (text === 'info@mysite.com' || text === 'dylan.thorne@alchemisecollectiveptyltd.com') {
   element.html = '<p><a href="mailto:dropusaline.shopdopadrop@gmail.com" style="color:#37e8ff;text-decoration:underline;overflow-wrap:anywhere">dropusaline.shopdopadrop@gmail.com</a></p>';
 }
}
