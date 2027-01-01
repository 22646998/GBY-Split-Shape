function gbyPixel(n){return Math.round(Number(n)*2)/2}
function defaults(){
 return {cols:3,rows:1,gx:20,gy:20,margin:0,link:true,group:false}
}
function requireGrid(condition,message){if(!condition)throw Error(message)}
function numbers(x){
 var cfg={link:!!x.link,group:!!x.group};
 ['cols','rows','gx','gy','margin'].forEach(function(k,i){
  var value=Number(x[k]);
  requireGrid(x[k]!==null&&String(x[k]).trim()!==''&&isFinite(value),'请填写所有数值');
  if(i<2)requireGrid(value>=1&&value===Math.floor(value),'行数和列数必须是正整数');
  else requireGrid(value>=0,'间距和边距不能小于 0');
  cfg[k]=i<2?value:gbyPixel(value)
 });
 if(cfg.link)cfg.gy=cfg.gx;
 requireGrid(cfg.cols*cfg.rows>1,'请至少分成两格');
 requireGrid(cfg.cols*cfg.rows<=1200,'一次最多生成 1,200 个图层，请减少行列数');
 return cfg
}
function measureGrid(box,p){
 var width=(box.w-p.margin*2-p.gx*(p.cols-1))/p.cols;
 var height=(box.h-p.margin*2-p.gy*(p.rows-1))/p.rows;
 requireGrid(isFinite(width)&&width>=.01,'可用宽度不足，请减小列间距或边距');
 requireGrid(isFinite(height)&&height>=.01,'可用高度不足，请减小行间距或边距');
 return {w:width,h:height,stepX:width+p.gx,stepY:height+p.gy}
}
function checkAll(boxes,p){
 requireGrid(boxes.length*p.rows*p.cols<=1200,'一次最多生成 1,200 个图层，请减少选区或行列数');
 return boxes.map(function(box,i){
  try{return measureGrid(box,p)}catch(e){throw Error((boxes.length>1?'第 '+(i+1)+' 个图层'+ '，':'')+e.message)}
 })
}
var sk=require('sketch/dom'),ui=require('sketch/ui'),prefs=require('sketch/settings');
var sessionKey='local.gby.sketch.splitshape.shelf',prefKey='grid.v1';
function getPrefs(){try{return numbers(prefs.settingForKey(prefKey))}catch(err){return defaults()}}
function selectionForGrid(doc){
 requireGrid(doc,'请先打开一个 Sketch 文档');
 var items=doc.selectedLayers.layers.slice();
 requireGrid(items.length,'请在画布上选择要分割的图形');
 var ids=Object.create(null);
 items.forEach(function(item){ids[item.id]=true});
 var boxes=items.map(function(l){
  var parent=l.parent, f=l.frame, t=l.transform;
  requireGrid(parent&&['Page','Group','Artboard','SymbolMaster'].indexOf(parent.type)>=0,'请选择完整的形状或编组');
  requireGrid(['Shape','ShapePath','Image','Group','SymbolInstance'].indexOf(l.type)>=0&&!l.isFrame&&!l.isGraphicFrame&&!l.isVariantSet,'请选择形状、图片、普通编组或组件实例');
  requireGrid(!l.hidden&&!l.isMask&&!l.hasClippingMask,'无法分割隐藏图层或蒙版');
  requireGrid(!parent.stackLayout,'请移出自动布局后再分割');
  for(var a=l;a&&a.type!=='Page';a=a.parent){
   requireGrid(!a.locked,'请先解锁图层和父级');
   if(a!==l)requireGrid(!ids[a.id],'请不要同时选中编组和其中的图层')
  }
  requireGrid(f.width>0&&f.height>0,'请选择有宽度和高度的图层');
  return {id:l.id,parent:parent.id,x:f.x,y:f.y,w:f.width,h:f.height,rotation:t.rotation,flipX:!!t.flippedHorizontally,flipY:!!t.flippedVertically}
 });
 return {items:items,boxes:boxes,key:JSON.stringify([doc.id,doc.selectedPage.id,boxes]),name:items[0].name}
}
function previewData(sel){
 var b=sel.boxes[0],pic=null;
 if(!b.rotation&&sel.items[0].type!=='SymbolInstance'){
  try{
   var scale=Math.min(3,480/Math.max(b.w,b.h));
   if(scale>=.01){
    var png=sk['export'](sel.items[0],{formats:'png',output:false,scales:String(scale),trimmed:false,'save-for-web':true});
    if(png&&png.length<1600000)pic=png.toString('base64')
   }
  }catch(e){}
 }
 return {key:sel.key,name:sel.name,boxes:sel.boxes.map(function(x){return {w:x.w,h:x.h}}),image:pic}
}
function cellFrame(box,grid,cfg,i,j){
 var w=grid.w,h=grid.h,dx=cfg.margin+grid.stepX*i+(w-box.w)/2,dy=cfg.margin+grid.stepY*j+(h-box.h)/2;
 var r=box.rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
 return {x:box.x+(box.w-w)/2+dx*c-dy*s,y:box.y+(box.h-h)/2+dx*s+dy*c,width:w,height:h}
}
function createParts(src,box,grid,cfg){
 var group=cfg.group?new sk.Group({name:src.name+' / '+cfg.cols+' × '+cfg.rows}):null;
 var parts=[];
 for(var row=0;row<cfg.rows;row++){
  for(var col=0;col<cfg.cols;col++){
   var f=cellFrame(box,grid,cfg,col,row);
   var copy=sk.fromNative(src.sketchObject.copy());
   copy.frame=new sk.Rectangle(f);
   requireGrid(Math.abs(copy.frame.width-f.width)<.02&&Math.abs(copy.frame.height-f.height)<.02,'图层无法按指定尺寸缩放，请检查比例锁定');
   copy.name=src.name+' · '+(row+1)+'-'+(col+1);
   if(group)copy.parent=group;
   parts.push(copy)
  }
 }
 if(group){group.adjustToFit();return [group]}
 return parts
}
function gridUndoManager(doc){
 var ctrl=doc.sketchObject.windowControllers().firstObject();
 return doc.sketchObject.undoManager()||(ctrl&&ctrl.window()&&ctrl.window().undoManager())
}
function splitSelection(doc,raw,expected){
 var sel=selectionForGrid(doc),cfg=numbers(raw);
 if(expected!==undefined)requireGrid(expected===sel.key,'选区已变化，请核对预览后再分割');
 var grids=checkAll(sel.boxes,cfg);
 // All geometry and new layers are prepared without changing the document.
 var jobs=sel.items.map(function(layer,i){
  return {src:layer,parent:layer.parent,index:layer.index,parts:createParts(layer,sel.boxes[i],grids[i],cfg)}
 });
 var undo=gridUndoManager(doc),added=[],started=false;
 try{
  if(undo){undo.beginUndoGrouping();started=true}
  jobs.forEach(function(job){
   var at=job.src.index+1;
   job.parts.forEach(function(p,i){
    job.parent.sketchObject.insertLayer_atIndex(p.sketchObject,at+i);
    added.push(p);
    requireGrid(p.parent&&p.parent.id===job.parent.id,'无法放入原图层所在位置')
   })
  });
  jobs.forEach(function(job){job.src.remove()});
  doc.selectedLayers.layers=added;
  if(undo)undo.setActionName('网格分割')
 }catch(e){
  for(var k=added.length-1;k>=0;k--)if(added[k].parent)added[k].remove();
  jobs.slice().sort(function(a,b){return a.index-b.index}).forEach(function(job){
    if(!job.src.parent)job.parent.sketchObject.insertLayer_atIndex(job.src.sketchObject,job.index)
  });
  doc.selectedLayers.layers=sel.items;
  throw e
 }finally{if(started)undo.endUndoGrouping()}
 return {count:cfg.cols*cfg.rows*jobs.length,parts:added}
}
function onAgain(){
 try{
  var result=splitSelection(sk.getSelectedDocument(),getPrefs());
  ui.message('已分割为 '+result.count+' 个图层')
 }catch(e){ui.message(e.message||'分割失败，请检查选区')}
}
// The last expanded GBY panel owns the wide slot. No panel opens a peer.
var ownerKey='local.gby.sidebar.active.v1';
var peerKey='local.iconshelf.sketch.shelf2';
var isoKey='local.gby.sketch.projection25d.shelf';
var chartKey='local.gby.sketch.chart.shelf';
var railKey='local.pluginshelf.sketch.panel';
// All GBY panels occupy the same slot. Only the visible frame is limited by
// the current Sketch window. The rail and collapsed tabs never supply a width.
var gbyWidthKey='local.gby.sidebar.preferredWidth.v2';
var gbyPreferredWidth=248;
function gbyClampWidth(n){
 return Math.max(248,Math.min(1000,Math.round(n)))
}
function gbyStoreWidth(dict,width){
 dict.setObject_forKey(NSString.stringWithString(String(width)),gbyWidthKey);
 try{NSUserDefaults.standardUserDefaults().setInteger_forKey(width,gbyWidthKey)}catch(ignore){}
}
function gbyReadWidth(dict){
 var n=Number(dict.objectForKey(gbyWidthKey));
 if(!(n>=248&&n<=1000)){
  try{n=Number(NSUserDefaults.standardUserDefaults().integerForKey(gbyWidthKey))}catch(ignore){}
  if(!(n>=248&&n<=1000)){
   // Migrate once, before changing ownership, preferring the open panel.
   var active=String(dict.objectForKey(ownerKey));
   var view=gbySessions.indexOf(active)>=0?dict.objectForKey(active):null;
   n=view?Number(view.frame().size.width):0;
   if(!(n>=248)){
    try{n=Number(require('sketch/settings').settingForKey('gbyWidth.v1'))}catch(ignore){}
   }
   n=isFinite(n)&&n>0?gbyClampWidth(n):248;
   gbyStoreWidth(dict,n);
  }else{
   dict.setObject_forKey(NSString.stringWithString(String(n)),gbyWidthKey);
  }
 }
 gbyPreferredWidth=gbyClampWidth(n);
}
var gbySessions=["local.iconshelf.sketch.shelf2", "local.gby.sketch.projection25d.shelf", "local.gby.sketch.chart.shelf", "local.gby.sketch.splitshape.shelf", "local.gby.sketch.rename.shelf", "local.gby.sketch.line.shelf", "local.gby.sketch.cloud.shelf", "local.gby.sketch.bar.shelf", "local.gby.sketch.heat.shelf", "local.gby.sketch.thiings.shelf", "local.gby.sketch.chinalogo.shelf", "local.gby.sketch.jelly.shelf"];
function notifyPanels(dict){
  gbySessions.concat(railKey).forEach(function(key){
    if(key===sessionKey)return;
    var view=dict.objectForKey(key);
    if(view&&view.respondsToSelector('evaluateJavaScript:completionHandler:')){
      view.evaluateJavaScript_completionHandler('window.gbyLayoutSync && window.gbyLayoutSync()',null)
    }
  })
}
function setSlot(dict,expanded){
  if(expanded)gbyReadWidth(dict);
  if(expanded)dict.setObject_forKey(NSString.stringWithString(sessionKey),ownerKey);
  else if(String(dict.objectForKey(ownerKey))===sessionKey)dict.removeObjectForKey(ownerKey);
  notifyPanels(dict)
}
// Use the AppKit window and the visible split panes only. Never change a
// divider, Sketch's view constraints, or the size of a document view.
function activeHost(){
  var ctrl=NSDocumentController.sharedDocumentController();
  var doc=ctrl.currentDocument(),docs=ctrl.documents();
  if(!doc&&docs.count()===1)doc=docs.firstObject();
  if(!doc){
    var app=NSApplication.sharedApplication(),ordered=app.orderedWindows();
    for(var j=0;j<ordered.count();j++){
      var candidate=ordered.objectAtIndex(j);
      if(!candidate.isVisible()||!candidate.windowController())continue;
      var source=candidate.windowController().document();
      if(source&&docs.containsObject(source))return candidate;
    }
  }
  if(!doc)return null;
  var ctrls=doc.windowControllers();
  var main=NSApplication.sharedApplication().mainWindow(),visible=null;
  for(var i=0;i<ctrls.count();i++){
    var w=ctrls.objectAtIndex(i).window();
    if(w && w.isVisible()){
      if(main && w.windowNumber()===main.windowNumber())return w;
      if(!visible)visible=w;
    }
  }
  return visible;
}
// The same split can report [sidebar, canvas, inspector] or
// [sidebar, inspector, canvas]. Never infer geometry from subview indices.
function gbyCanvas(root){
  var bounds=root.bounds(),left=Number(bounds.origin.x),right=left+Number(bounds.size.width);
  function box(view){
    var f=view.convertRect_toView(view.bounds(),root);
    var x=Number(f.origin.x),width=Number(f.size.width);
    if(width<15 || x+width<=left || x>=right)return null;
    return {left:Math.max(left,x),right:Math.min(right,x+width)};
  }
  try{
    var host=root.window(),doc=host.windowController().document();
    var view=doc&&doc.contentDrawView();
    if(view&&view.window()&&view.window().isEqual(host)&&!view.isHidden()){
      var canvas=box(view);
      if(canvas)return canvas;
    }
  }catch(ignore){}
  // A document may still be attaching its drawing view during tab switches.
  var subs=root.subviews();
  for(var i=0;i<subs.count();i++){
    var split=subs.objectAtIndex(i);
    if(!split.isKindOfClass(NSSplitView.class())||!split.isVertical()||split.isHidden())continue;
    var items=split.subviews(),visible=[];
    for(var j=0;j<items.count();j++){
      var item=items.objectAtIndex(j);
      if(item.isHidden()||split.isSubviewCollapsed(item))continue;
      var rect=box(item);
      if(rect)visible.push(rect);
    }
    visible.sort(function(a,b){return a.left-b.left});
    if(visible.length===3)return visible[1];
    if(visible.length===2){
      var first=visible[0],last=visible[1];
      return first.right-first.left>last.right-last.left?first:last;
    }
    if(visible.length===1)return visible[0];
  }
  return {left:left,right:right-Math.min(262,(right-left)*.29)};
}

function shelfFrame(root,mini){
  var b=root.bounds(),canvas=gbyCanvas(root),edge=canvas.right,canvasLeft=canvas.left;
  var top=50,dock=NSThread.mainThread().threadDictionary(),rail=dock.objectForKey(railKey);
  var mounted=gbySessions.filter(function(k){return !!dock.objectForKey(k)});
  var room=Math.floor(edge-canvasLeft)-((rail||mounted.length>1)?44:0);
  if(mini){
    var active=String(dock.objectForKey(ownerKey));
    var other=mounted.indexOf(active)>=0?dock.objectForKey(active):null;
    if(other&&other.window()&&other.window().isEqual(root.window()))edge-=Math.max(248,Math.round(other.frame().size.width));
    var tabs=mounted.filter(function(k){return k!==active});
    top+=50*Math.max(0,tabs.indexOf(sessionKey));
    var handleY=b.origin.y+(root.isFlipped()?top:b.size.height-top-44);
    return NSMakeRect(Math.floor(edge-44),Math.round(handleY),44,44);
  }
  var width=gbyClampWidth(Math.min(gbyPreferredWidth,room));
  var y=b.origin.y+(root.isFlipped()?top:0);
  return NSMakeRect(Math.floor(edge-width),Math.round(y),width,Math.max(100,Math.floor(b.size.height-top)));
}
// Paint only the strip behind Sketch's own top controls. The two existing
// panes keep their positions, and the native toolbar stays above the strip.
function backdropHost(root,rect){
  var subs=root.subviews(),point=rect.origin.x+rect.size.width/2;
  var pane=null;
  for(var i=0;i<subs.count();i++){
    var split=subs.objectAtIndex(i);
    if(!split.isKindOfClass(NSSplitView.class())||!split.isVertical()||split.isHidden())continue;
    var sections=split.subviews();
    for(var j=0;j<sections.count();j++){
      var part=sections.objectAtIndex(j),frame=part.convertRect_toView(part.bounds(),root);
      if(!part.isHidden() && frame.origin.x<point && point<frame.origin.x+frame.size.width){pane=part;break}
    }
    break;
  }
  for(var depth=0;pane&&depth<6;depth++){
    var kids=pane.subviews(),base=null,sz=pane.bounds().size;
    for(var k=0;k<kids.count();k++){
      var child=kids.objectAtIndex(k);
      if(child.isHidden()||child.frame().size.width<sz.width*.94||child.frame().size.height<sz.height*.94)continue;
      if(base)return base;
      base=child;
    }
    pane=base;
  }
  return null;
}
// Ask the owning view to release its timers, native handles and layout slot.
// A second close, or closing a folded panel, must never toggle another tool.
function onClose(context){
  var view=NSThread.mainThread().threadDictionary().objectForKey(sessionKey);
  if(!view)return;
  view.evaluateJavaScript_completionHandler("window.webkit.messageHandlers.splitView.postMessage(JSON.stringify({op:'close'}))",null);
}
function onRun(context){
  var dict=NSThread.mainThread().threadDictionary(),old=dict.objectForKey(sessionKey);
  if(old){old.evaluateJavaScript_completionHandler('window.toggleSplit && window.toggleSplit()',null);return}
  var hostWindow=activeHost();
  if(!hostWindow){ui.message('请先打开一个 Sketch 文档');return}
  gbyReadWidth(dict);
  var fiber=require('sketch/async').createFiber();
  var web,bridge,ctl,timer=null,dead=false,busy=false,lastKey=null,ready=false;
  var hostNum=null,prevBox='',mini=false,misses=0,nextPreview=0;
  var cap=null,capEdge=null,capKey='',night=false;
  function dropCap(){
    if(capEdge)capEdge.removeFromSuperview();
    if(cap)cap.removeFromSuperview();
    cap=null;capEdge=null;capKey='';
  }
  function paintStrip(back,frame,color){
    var box=NSBox.alloc().initWithFrame(frame);
    box.setTitlePosition(0);box.setBoxType(4);box.setBorderWidth(0);
    box.setCornerRadius(0);box.setTransparent(false);
    box.setFillColor(color);
    box.setAutoresizingMask(back.isFlipped()?33:9);
    back.addSubview(box);
    box.setFrame(frame);
    return box;
  }
  function updateCap(root,rect,token){
    if(mini){dropCap();return}
    var key=String(root.window().windowNumber())+':'+token+':'+String(night);
    if(cap&&capEdge&&capEdge.window()&&capKey===key&&cap.window()&&cap.window().isEqual(root.window()))return;
    try{
      var back=backdropHost(root,rect);
      if(back&&cap&&capEdge&&cap.superview()&&cap.superview().isEqual(back)&&capKey.split(':').pop()===String(night)){
        var bb=root.bounds(),yy=bb.origin.y+(root.isFlipped()?0:bb.size.height-50);
        cap.setFrame(back.convertRect_fromView(NSMakeRect(rect.origin.x,yy,rect.size.width,50),root));
        capEdge.setFrame(back.convertRect_fromView(NSMakeRect(rect.origin.x,yy,1,50),root));
        capKey=key;return
      }
      dropCap();
      if(!back)return;
      var b=root.bounds(),y=b.origin.y+(root.isFlipped()?0:b.size.height-50);
      var strip=NSMakeRect(rect.origin.x,y,rect.size.width,50);
      var mapped=back.convertRect_fromView(strip,root);
      var tone=night?NSColor.colorWithSRGBRed_green_blue_alpha(35/255,36/255,41/255,1):NSColor.whiteColor();
      cap=paintStrip(back,mapped,tone);
      // Continue the WebView's 1 pt --edge border under the toolbar.
      var line=night?NSColor.colorWithSRGBRed_green_blue_alpha(55/255,57/255,64/255,1):NSColor.colorWithSRGBRed_green_blue_alpha(237/255,237/255,237/255,1);
      capEdge=paintStrip(back,back.convertRect_fromView(NSMakeRect(strip.origin.x,strip.origin.y,1,strip.size.height),root),line);
      capKey=key;
    }catch(ignore){dropCap()}
  }

  function evalPanel(js){if(!dead&&web)web.evaluateJavaScript_completionHandler(js,null)}
  function clean(){
    if(dead)return;
    dead=true;dropCap();
    if(timer!==null){clearInterval(timer);timer=null}
    try{if(ctl)ctl.removeScriptMessageHandlerForName('splitView')}catch(ignore){}
    if(web){web.stopLoading();web.removeFromSuperview()}
    if(dict.objectForKey(sessionKey)){
      dict.removeObjectForKey(sessionKey);setSlot(dict,false)
    }
  }
  function finish(){if(dead)return;clean();setTimeout(function(){fiber.cleanup()},20)}
  var firstLoad=true;
  function update(force){
    if(dead||mini||!ready||busy)return;
    var info,key;
    try{
      var sel=selectionForGrid(sk.getSelectedDocument());
      key=sel.key;if(!force&&key===lastKey)return;
      info=previewData(sel)
    }catch(e){
      key=String(e.message||'请重新选择图形');
      if(!force&&key===lastKey)return;
      info={error:key}
    }
    lastKey=key;
    evalPanel('window.splitInput('+JSON.stringify(info)+','+(firstLoad?JSON.stringify(getPrefs()):'null')+')');
    firstLoad=false
  }
  // The AppKit backing surface extends beyond the rounded HTML button.
  // Mask its two left corners (minX/minY and minX/maxY) only when folded.
  var clipped=false;
  function clipHandle(){
    if(mini===clipped)return;
    var layer=web.layer();
    if(!layer||!layer.respondsToSelector('setMaskedCorners:'))return;
    layer.setMaskedCorners(mini?5:15);
    layer.setCornerRadius(mini?11:0);
    layer.setMasksToBounds(mini);
    clipped=mini;
  }
  function gbyResize(data){
    if(mini||!web||!web.window()||String(dict.objectForKey(ownerKey))!==sessionKey)return;
    if(typeof data.width!=='number'||!isFinite(data.width))return;
    var requested=gbyClampWidth(data.width);
    if(requested!==gbyPreferredWidth){
      gbyPreferredWidth=requested;
      attach(web.window());
    }
    if(data.commit===true){
      gbyStoreWidth(dict,gbyPreferredWidth);
      notifyPanels(dict);
    }
  }
  function gbyTrackRail(rect,host){
    if(mini||String(dict.objectForKey(ownerKey))!==sessionKey)return;
    var rail=dict.objectForKey(railKey);
    if(!rail||!rail.superview()||!rail.superview().isEqual(host.contentView()))return;
    var f=rail.frame(),x=rect.origin.x-f.size.width;
    if(Number(f.origin.x)!==x)rail.setFrameOrigin(NSMakePoint(x,f.origin.y));
  }
  function attach(host){
    var folded=String(dict.objectForKey(ownerKey))!==sessionKey;
    if(mini!==folded){
      mini=folded;
      nextPreview=0;
      if(ready)evalPanel('window.syncSplit('+String(mini)+')');
    }
    var root=host.contentView(),rect=shelfFrame(root,mini);
    var token=String(NSStringFromRect(rect)),num=host.windowNumber();
    updateCap(root,rect,token);
    if(hostNum!==num || !web.superview() || !web.superview().isEqual(root)){
      web.removeFromSuperview();
      web.setAutoresizingMask(mini?(root.isFlipped()?33:9):17);
      web.setFrame(rect);
      root.addSubview(web);
      hostNum=num;
      prevBox=token;
    }else if(prevBox!==token || String(NSStringFromRect(web.frame()))!==token){
      web.setAutoresizingMask(mini?(root.isFlipped()?33:9):17);
      web.setFrame(rect);prevBox=token;
    }
    if(!mini)gbyTrackRail(rect,host);
    clipHandle();
  }

  function follow(){
    if(dead)return;
    try{
      var host=activeHost();
      if(!host){
        if(++misses>=5&&NSDocumentController.sharedDocumentController().documents().count()===0)finish();
        return;
      }
      attach(host);misses=0;
      if(!mini&&Date.now()>=nextPreview){
        nextPreview=Date.now()+480;
        update(false)
      }
    }catch(e){if(++misses>6)finish()}
  }
  function receive(body){
    if(dead||busy)return;
    var data=JSON.parse(String(body));
    if(data.op==='close'){finish();return}
    if(data.op==='ready'||data.op==='appearance'){
      night=!!data.night;
      if(data.op==='ready')ready=true;
      if(web.window())attach(web.window());
      if(data.op==='ready'){evalPanel('window.syncSplit('+String(mini)+')');update(true)}
      return
    }
    if(data.op==='gbyWidth'){gbyResize(data);return}
    if(data.op==='syncDock'){follow();return}
    if(data.op==='shrink'){
      setSlot(dict,!data.value);
      follow();return
    }
    if(mini||String(dict.objectForKey(ownerKey))!==sessionKey)return;
    if(data.op==='refresh'){update(true);return}
    if(data.op==='previous'){firstLoad=true;update(true);return}
    if(data.op!=='split'&&data.op!=='save')return;
    busy=true;
    try{
      var cfg=numbers(data.cfg),message='参数已保存';
      if(data.op==='split'){
        requireGrid(typeof data.key==='string'&&data.key.length,'请重新选择图形');
        var result=splitSelection(sk.getSelectedDocument(),cfg,data.key);
        message='已分割为 '+result.count+' 个图层，可按 ⌘Z 撤销。'
      }
      try{prefs.setSettingForKey(prefKey,cfg)}catch(ignore){message=data.op==='split'?'分割成功，未能保存参数':'未能保存参数'}
      busy=false;
      if(data.op==='split')update(true);
      evalPanel('window.splitDone(true,'+JSON.stringify(message)+')')
    }catch(e){
      busy=false;update(false);
      evalPanel('window.splitDone(false,'+JSON.stringify(String(e.message||'无法分割所选图层'))+')')
    }
  }
  try{
    var url=context.plugin.urlForResourceNamed('panel.html');
    if(!url)throw Error('找不到侧栏文件');
    var transferKey=sessionKey+'.widthUpgrade.v1';
    var retained=dict.objectForKey(transferKey);
    if(retained&&(!retained.isKindOfClass(WKWebView.class())||!retained.URL()||!retained.URL().isEqual(url)))retained=null;
    if(retained)night=String(retained.effectiveAppearance().name()).indexOf('Dark')!==-1;
    var conf=retained?retained.configuration():WKWebViewConfiguration.alloc().init();
    ctl=conf.userContentController();
    var ident='GBYSplitDock'+String(NSUUID.UUID().UUIDString()).split('-').join('');
    var factory=MOClassDescription.allocateDescriptionForClassWithName_superclass(ident,NSObject);
    factory.addInstanceMethodWithSelector_function('userContentController:didReceiveScriptMessage:',function(c,msg){
      if(!dead&&msg.frameInfo().isMainFrame())receive(msg.body())
    });
    factory.registerClass();
    bridge=NSClassFromString(ident).new();
    ctl.addScriptMessageHandler_name(bridge,'splitView');
    web=retained||WKWebView.alloc().initWithFrame_configuration(shelfFrame(hostWindow.contentView(),false),conf);
    dict.setObject_forKey(web,sessionKey);setSlot(dict,true);
    fiber.onCleanup(function(){if(!dead)clean()});
    attach(hostWindow);timer=setInterval(follow,250);
    if(retained){
      dict.removeObjectForKey(transferKey);
      ready=true;
      var html=String(NSString.stringWithContentsOfURL_encoding_error(url,4,null));
      var addon=html.split('<!--GBY-WIDTH-START-->')[1].split('<!--GBY-WIDTH-END-->')[0];
      addon=addon.slice(addon.indexOf('>')+1,addon.lastIndexOf('<'));
      web.evaluateJavaScript_completionHandler(addon+'\nwindow.syncSplit(false);',null);
    }else web.loadFileURL_allowingReadAccessToURL(url,url.URLByDeletingLastPathComponent());
  }catch(e){clean();ui.alert('无法打开 GBY-Split Shape',String(e));fiber.cleanup()}
}
