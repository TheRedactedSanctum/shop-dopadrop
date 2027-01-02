// One bounded native Wix HtmlComponent owns the closed launcher and open dashboard.
// Position is the only persisted value. Dashboard replies are scoped by the
// enclosing member/session handler and this component's cycle/generation.
const KEY='dopa-grimroot-tracker-position:v1';
const validIndex=value=>Number.isInteger(value)&&value>=0&&value<=8;
const clamp=value=>Math.max(0,Math.min(8,Math.round(value)));
const actions=new Set(['dashboard','dashboard-next','sign-in','state','encounters','collect-encounter','enter-cave','forest','tavern','daily-clue','welcome-closed']);

export function bindNativeTracker(frame, {positioner, surface, storage, boundingRect, onAction, restoreLegacy, hideLegacy, route}) {
    if (!frame||typeof frame.onMessage!=='function'||typeof frame.postMessage!=='function'||!positioner?.customClassList||!['home','native'].includes(surface)) return null;
    const cls=positioner.customClassList, originRoute=route();
    // Default above the site's chat button; valid saved positions remain untouched.
    let pos={x:8,y:7}, cycle='', ordinal=0, rendered=false, open=false, expectedAck=null, drag=null, layoutPending=false, layoutTimer=null, dragTimer=null;
    const active=()=>route()===originRoute;
    try {const saved=JSON.parse(storage.getItem(KEY)||'null');if(validIndex(saved?.x)&&validIndex(saved?.y))pos={x:saved.x,y:saved.y};} catch(_){}
    const place=()=>{
        for(let i=0;i<=8;i++){cls.remove('dopa-tracker-x'+i);cls.remove('dopa-tracker-y'+i);}
        cls.add('dopa-tracker-x'+pos.x);cls.add('dopa-tracker-y'+pos.y);
    };
    const show=()=>cls.remove('dopa-tracker-pending');
    const hide=()=>cls.add('dopa-tracker-pending');
    const send=(message,token=cycle)=>{if(active()&&token===cycle)frame.postMessage({...message,cycle:token});};
    const stopLayout=()=>{if(layoutTimer!==null)clearTimeout(layoutTimer);layoutTimer=null;layoutPending=false;};
    const stopDragSurface=(phase='end')=>{if(dragTimer!==null)clearTimeout(dragTimer);dragTimer=null;drag=null;cls.remove('dopa-tracker-drag-active');dragAck(phase);};
    const armDragTimeout=()=>{if(dragTimer!==null)clearTimeout(dragTimer);dragTimer=setTimeout(()=>{if(drag)stopDragSurface('timeout')},1500);dragTimer?.unref?.();};
    const invalidate=()=>{
        stopLayout();if(drag)stopDragSurface('cancel');
        ++ordinal;cycle=Date.now()+'-'+ordinal;expectedAck=null;rendered=false;open=false;drag=null;
        cls.remove('dopa-tracker-open');hide();restoreLegacy();send({type:'RABBIT_NATIVE_INIT'});
    };
    const emit=message=>{if(rendered)send(message);};
    const persist=()=>{try{storage.setItem(KEY,JSON.stringify(pos));}catch(_){}};
    const dragAck=phase=>send({type:'RABBIT_NATIVE_DRAG_ACK',phase,x:pos.x,y:pos.y});
    cls.add('dopa-native-tracker-host');cls.add('dopa-tracker-'+surface);hide();place();
    frame.onMessage(event=>{
        const data=event?.data;if(!active()||!data||typeof data!=='object')return;
        if(data.type==='RABBIT_NATIVE_READY'){if(!cycle)invalidate();else if(!rendered)send({type:'RABBIT_NATIVE_INIT'});return;}
        if(!cycle||data.cycle!==cycle)return;
        if(data.type==='RABBIT_NATIVE_RENDERED'){
            if(expectedAck===null||data.signedIn!==expectedAck)return;
            expectedAck=null;if(rendered||layoutPending)return;
            // Prove actual rendered iframe sizing before retiring the legacy launcher.
            // The measurement expansion is invisible and cannot catch host clicks.
            layoutPending=true;cls.add('dopa-tracker-open');send({type:'RABBIT_NATIVE_MEASURE'});
            const token=cycle;layoutTimer=setTimeout(()=>{if(token===cycle&&layoutPending){stopLayout();cls.remove('dopa-tracker-open');hide();restoreLegacy();}},5000);
            layoutTimer?.unref?.();return;
        }
        if(data.type==='RABBIT_NATIVE_LAYOUT_READY'){
            if(!layoutPending||!Number.isFinite(data.width)||!Number.isFinite(data.height)||data.width<240||data.height<240)return;
            stopLayout();cls.remove('dopa-tracker-open');rendered=true;show();hideLegacy();return;
        }
        if(data.type==='RABBIT_NATIVE_OPEN'){
            if(!rendered||open)return;if(drag)stopDragSurface('cancel');open=true;cls.add('dopa-tracker-open');send({type:'RABBIT_NATIVE_OPENED'});return;
        }
        if(data.type==='RABBIT_NATIVE_CLOSE'){if(!open)return;send({type:'RABBIT_NATIVE_RESET'});invalidate();return;}
        if(data.type==='RABBIT_NATIVE_NUDGE'){
            if(open||!rendered||![-1,0,1].includes(data.dx)||![-1,0,1].includes(data.dy)||Math.abs(data.dx)+Math.abs(data.dy)!==1)return;
            pos={x:clamp(pos.x+data.dx),y:clamp(pos.y+data.dy)};place();persist();dragAck('keyboard');return;
        }
        if(data.type==='RABBIT_NATIVE_DRAG_START'){
            if(open||!rendered)return;const now={start:{...pos},size:{w:724,h:724},token:cycle,dx:0,dy:0};drag=now;cls.add('dopa-tracker-drag-active');armDragTimeout();dragAck('start');
            Promise.resolve().then(boundingRect).then(value=>{if(drag!==now||now.token!==cycle)return;let w=value?.window?.width,h=value?.window?.height;if(Number.isFinite(w)&&Number.isFinite(h))now.size={w:Math.max(80,w),h:Math.max(80,h)};move(now);dragAck('measured');}).catch(()=>{});
            return;
        }
        if(data.type==='RABBIT_NATIVE_DRAG'){
            if(open||!rendered||!drag||!Number.isFinite(data.dx)||!Number.isFinite(data.dy))return;
            drag.dx=Math.max(-4000,Math.min(4000,data.dx));drag.dy=Math.max(-4000,Math.min(4000,data.dy));armDragTimeout();move(drag);dragAck('move');return;
        }
        if(data.type==='RABBIT_NATIVE_DRAG_END'){if(drag&&rendered&&!open){move(drag);persist();stopDragSurface();}return;}
        if(data.type!=='rabbit-hole-action'||!actions.has(data.action))return;
        if(data.action!=='dashboard'&&!rendered)return;
        if(data.action==='collect-encounter'&&(!open||typeof data.day!=='string'))return;
        const token=cycle;
        return onAction({data},message=>{
            if(!active()||cycle!==token)return;
            if(message.type==='RABBIT_WIDGET_RESULT'&&message.action==='dashboard'){
                if(message.ok===true&&message.payload?.progress) expectedAck=true;
                else if(message.ok===false&&message.error==='MEMBER_LOGIN_REQUIRED')expectedAck=false;
                else {expectedAck=null;hide();restoreLegacy();}
            }
            send(message,token);
        });
    });
    function move(state){
        if(!state.size)return;
        pos={x:clamp(state.start.x+state.dx/Math.max(1,state.size.w-96)*8),y:clamp(state.start.y+state.dy/Math.max(1,state.size.h-96)*8)};place();
    }
    return {reset:invalidate,emit,isRendered:()=>rendered};
}
