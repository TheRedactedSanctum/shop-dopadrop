(() => {
 const TAG='grimroot-floating-gem', KEY='grimroot.gem.position.v1', SIZE=44, PAD=12;
 const WIDGET_ORIGIN='https://theredactedsanctum.github.io';
 const WIDGET_URL=WIDGET_ORIGIN+'/shop-dopadrop/rabbit-widget.html?v=grimroot-floating-20261228-safe2&shell=1';
 const ACTIONS=new Set(['dashboard','dashboard-next','sign-in','state','encounters','collect-encounter','enter-cave','forest','tavern','daily-clue','welcome-closed']);
 const clamp=(n,min,max)=>Math.min(Math.max(n,min),Math.max(min,max));
 const bound=(p,w,h)=>({x:clamp(p.x,PAD,w-SIZE-PAD),y:clamp(p.y,PAD,h-SIZE-PAD)});
 const parse=(raw,w,h)=>{try{const p=JSON.parse(raw);if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))return bound(p,w,h)}catch{}return bound({x:w-SIZE-20,y:h-SIZE-20},w,h)};
 if(typeof customElements==='undefined'){if(typeof module==='object'&&module.exports)module.exports={bound,parse,SIZE,PAD};return;}
 if(customElements.get(TAG))return;
 class GrimrootFloatingGem extends HTMLElement {
  static get observedAttributes(){return ['rabbit-bind','rabbit-result'];}
  connectedCallback(){
   if(this.shadowRoot){window.addEventListener('resize',this.onResize);window.addEventListener('message',this.onFrameMessage);this.onResize();this.signalReady();return;}
   const root=this.attachShadow({mode:'open'});
   root.innerHTML=`<style>:host{display:block;width:0;height:0;overflow:visible;pointer-events:none}.gem,.panel{pointer-events:auto}.gem[hidden]{display:none}.gem{box-sizing:border-box;position:fixed;z-index:9990;width:44px;height:44px;border:1px solid #fff8;border-radius:50% 50% 45% 55%;background:linear-gradient(135deg,#b6ff00 0 32%,#7a00ff 33% 62%,#ff00aa 63%);box-shadow:inset -3px -3px 0 #fff8,2px 3px 0 #ff00aa;transform:rotate(18deg);cursor:grab;touch-action:none;color:#fff;font-size:20px}.gem:active{cursor:grabbing}.gem:focus-visible{outline:3px solid #fff200;outline-offset:4px}.gem span{display:block;transform:rotate(-18deg)}.panel{position:fixed;right:12px;bottom:12px;width:min(360px,calc(100vw - 24px));height:min(410px,calc(100dvh - 24px));z-index:9991;border:none;background:transparent}.panel[hidden]{display:none}</style><button hidden class="gem" aria-label="Open Grimroot Trials member dashboard. Drag to move, or arrow keys to reposition." aria-expanded="false" type="button"><span aria-hidden="true">◆</span></button><iframe hidden class="panel" title="Grimroot Trials member dashboard"></iframe>`;
   this.button=root.querySelector('button');this.frame=root.querySelector('iframe');this.opened=false;this.ready=false;this.awaitingRender=false;this.drag=null;this.suppressClick=false;
   let raw=null;try{raw=localStorage.getItem(KEY)}catch{}
   this.position=parse(raw,innerWidth,innerHeight);this.renderPosition();
   this.onResize=()=>{this.position=bound(this.position,innerWidth,innerHeight);this.renderPosition()};
   this.onFrameMessage=e=>{
    const d=e.data;
    if(e.source!==this.frame.contentWindow||e.origin!==WIDGET_ORIGIN||!d||typeof d!=='object')return;
    if(d.type==='RABBIT_WIDGET_SHELL_CLOSE'){this.close();return;}
    if(d.type==='RABBIT_WIDGET_SHELL_READY'){this.ready=true;if(this.opened){this.sendOpen();this.dispatchEvent(new CustomEvent('rabbit-shell-open',{bubbles:true,composed:true}));}return;}
    if(d.type==='RABBIT_WIDGET_SHELL_RENDERED'){if(this.opened&&this.awaitingRender){this.awaitingRender=false;this.dispatchEvent(new CustomEvent('rabbit-shell-rendered',{bubbles:true,composed:true}));}return;}
    if(d.type!=='rabbit-hole-action'||!ACTIONS.has(d.action))return;
    if(d.action==='collect-encounter'&&typeof d.day!=='string')return;
    this.dispatchEvent(new CustomEvent('rabbit-action',{detail:JSON.stringify({type:d.type,action:d.action,...(d.action==='collect-encounter'?{day:d.day}:{})}),bubbles:true,composed:true}));
   };
   window.addEventListener('resize',this.onResize);window.addEventListener('message',this.onFrameMessage);
   this.button.addEventListener('pointerdown',e=>{if(e.button!==0)return;this.suppressClick=false;this.drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:{...this.position},moved:false};this.button.setPointerCapture(e.pointerId)});
   this.button.addEventListener('pointermove',e=>{const d=this.drag;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!d.moved&&Math.hypot(dx,dy)<7)return;d.moved=true;this.position=bound({x:d.start.x+dx,y:d.start.y+dy},innerWidth,innerHeight);this.renderPosition()});
   const finish=e=>{const d=this.drag;if(!d||d.id!==e.pointerId)return;this.drag=null;this.suppressClick=d.moved;if(d.moved)this.persist();if(this.button.hasPointerCapture(e.pointerId))this.button.releasePointerCapture(e.pointerId)};
   this.button.addEventListener('pointerup',finish);this.button.addEventListener('pointercancel',finish);
   this.button.addEventListener('click',e=>{if(this.suppressClick&&e.detail!==0){this.suppressClick=false;return;}this.suppressClick=false;this.open()});
   this.button.addEventListener('keydown',e=>{const deltas={ArrowLeft:[-16,0],ArrowRight:[16,0],ArrowUp:[0,-16],ArrowDown:[0,16]};const d=deltas[e.key];if(!d)return;e.preventDefault();this.position=bound({x:this.position.x+d[0],y:this.position.y+d[1]},innerWidth,innerHeight);this.renderPosition();this.persist()});
   this.signalReady();
  }
  signalReady(){if(!this.button||this.getAttribute('rabbit-bind')!=='ready')return;this.button.hidden=this.opened;this.dispatchEvent(new CustomEvent('rabbit-shell-ready',{bubbles:true,composed:true}));}
  disconnectedCallback(){window.removeEventListener('resize',this.onResize);window.removeEventListener('message',this.onFrameMessage)}
  renderPosition(){this.button.style.left=this.position.x+'px';this.button.style.top=this.position.y+'px'}
  persist(){try{localStorage.setItem(KEY,JSON.stringify(this.position))}catch{}}
  sendOpen(){this.frame.contentWindow.postMessage({type:'RABBIT_WIDGET_SHELL_OPEN'},WIDGET_ORIGIN)}
  open(){if(this.opened)return;this.opened=true;this.button.hidden=true;this.button.setAttribute('aria-expanded','true');this.frame.hidden=false;if(!this.frame.getAttribute('src'))this.frame.src=WIDGET_URL;else if(this.ready)this.sendOpen();}
  close(){this.opened=false;this.ready=false;this.awaitingRender=false;this.frame.hidden=true;this.frame.removeAttribute('src');this.button.hidden=false;this.button.setAttribute('aria-expanded','false');this.button.focus();this.dispatchEvent(new CustomEvent('rabbit-shell-closed',{bubbles:true,composed:true}))}
  attributeChangedCallback(name,old,value){if(old===value)return;if(name==='rabbit-bind'){this.signalReady();return;}if(name!=='rabbit-result'||!this.frame||!value)return;try{const envelope=JSON.parse(value);if(envelope.message?.type==='RABBIT_WIDGET_RESULT'||envelope.message?.type==='DOPA_SIGNUP_WELCOME'){this.awaitingRender=envelope.message.type==='RABBIT_WIDGET_RESULT'&&envelope.message.action==='dashboard'&&envelope.message.ok===true&&Boolean(envelope.message.payload?.progress);this.frame.contentWindow.postMessage(envelope.message,WIDGET_ORIGIN)}}catch{}}
 }
 customElements.define(TAG,GrimrootFloatingGem);
})();