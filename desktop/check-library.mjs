import assert from 'node:assert/strict';
import {createLibraryUI} from './assets/garden/library.mjs';

const previous=globalThis.document;
const panel={innerHTML:''},input={value:''};
globalThis.document={getElementById:id=>id==='library-panel'?panel:id==='library-q'?input:null};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
let count=0;
async function check(name,work){await work();count++;console.log('PASS',name)}
try{
 await check('library offers verified institutional entries without claiming a database session',()=>{
  const ui=createLibraryUI({api:()=>assert.fail('rendering a resource link must not fetch private data')});
  const html=ui.section();
  for(const url of ['https://www.lib.szu.edu.cn/er/access/16084','https://www.lib.szu.edu.cn/er/access/16075','https://www.lib.szu.edu.cn/opac/user/userinfo.aspx'])assert.ok(html.includes(url),url);
  assert.match(html,/知网/);assert.match(html,/万方/);assert.match(html,/个人借阅/);
  assert.doesNotMatch(html,/已获得机构授权|借阅记录已同步/);
 });
 await check('failed searches retain the exact typed keyword for retry',async()=>{
  input.value='量子力学';
  const ui=createLibraryUI({api:async()=>{throw Error('学校暂时连不上')}});
  await ui.click('library-search');
  assert.match(panel.innerHTML,/value="量子力学"/);assert.match(panel.innerHTML,/学校暂时连不上/);
  assert.match(panel.innerHTML,/图书馆原页/);
 });
 await check('empty pages keep the OPAC link, and page two can return to page one',async()=>{
  const ui=createLibraryUI({api:async url=>url.endsWith('page=1')?{page:1,items:Array(20).fill({title:'测试页'})}:{page:2,items:[]}});
  input.value='书';await ui.click('library-search');await ui.click('library-next');
  assert.match(panel.innerHTML,/图书馆原页/);assert.match(panel.innerHTML,/data-action="library-prev">/);
  assert.match(panel.innerHTML,/data-action="library-next" disabled/);
  await ui.click('library-prev');assert.match(panel.innerHTML,/第 1 页/);assert.match(panel.innerHTML,/测试页/);
 });
 await check('page navigation requests the next page instead of hiding results after the first twenty',async()=>{
  const calls=[];
  const ui=createLibraryUI({api:async url=>{calls.push(url);return {page:calls.length,items:Array.from({length:20},(_,i)=>({title:'书'+i,ctrl_no:String(i+1)}))}}});
  input.value='计算机';await ui.click('library-search');
  assert.match(panel.innerHTML,/library-next/);assert.match(panel.innerHTML,/第 1 页/);
  await ui.click('library-next');
  assert.match(calls[1],/page=2/);assert.match(panel.innerHTML,/第 2 页/);
  assert.doesNotMatch(panel.innerHTML,/找到 20 条/,'one page is not a known total');
 });
 await check('editing a pending query discards its old results and keeps controls retryable',async()=>{
  let finish;
  const ui=createLibraryUI({api:()=>new Promise(resolve=>{finish=resolve})});
  input.value='旧检索';const pending=ui.click('library-search');await tick();
  input.value='新检索';ui.input({target:{id:'library-q',value:input.value}});
  finish({page:1,items:[{title:'过期结果'}]});await pending;
  assert.doesNotMatch(ui.section(),/过期结果|检索中…/);
  assert.match(ui.section(),/value="新检索"/);
 });
 await check('a focused-input change during submit repaint cannot discard the successful query',async()=>{
  const originalDocument=globalThis.document;
  try{
   for(const keyword of ['合成图书','  合成图书  ']){
    let html='',blurred=false,finish,ui;
    const focused={id:'library-q',value:keyword};
    const livePanel={get innerHTML(){return html},set innerHTML(value){
     // Chromium emits change synchronously when submit replaces the edited,
     // still-focused input. The new loading markup is then installed.
     if(value.includes('检索中…')&&!blurred){blurred=true;ui.change({target:focused})}
     html=value;
    }};
    globalThis.document={getElementById:id=>id==='library-panel'?livePanel:id==='library-q'?focused:null};
    ui=createLibraryUI({api:()=>new Promise(resolve=>{finish=resolve})});
    ui.input({target:focused});const pending=ui.submit({id:'library-search-form'});
    assert.equal(blurred,true);
    finish({page:1,items:[{title:'合成图书检索结果',ctrl_no:'123'}]});await pending;
    assert.match(livePanel.innerHTML,/合成图书检索结果/);
    assert.doesNotMatch(livePanel.innerHTML,/检索中…|正在读取图书馆/);
   }
  }finally{globalThis.document=originalDocument}
 });
 await check('empty holdings are explained without claiming unavailable books',async()=>{
  const ui=createLibraryUI({api:async()=>({copies:[]})});
  const box={hidden:true,dataset:{},textContent:'',innerHTML:''};
  const button={dataset:{ctrl:'123'},parentElement:{querySelector:()=>box},textContent:''};
  await ui.click('library-copies',button);
  assert.match(box.innerHTML||box.textContent,/未返回馆藏|原页/);
 });
 await check('holdings escape school text and do not color unavailable books as borrowable',async()=>{
  const ui=createLibraryUI({api:async()=>({copies:[{location:'<img onerror=bad()>',call_no:'<script>',status:'不可供出借'}]})});
  const box={hidden:true,dataset:{},textContent:'',innerHTML:''};
  const button={dataset:{ctrl:'123'},parentElement:{querySelector:()=>box},textContent:''};
  await ui.click('library-copies',button);
  assert.ok(box.innerHTML.includes('&lt;img'));assert.ok(box.innerHTML.includes('&lt;script&gt;'));
  assert.doesNotMatch(box.innerHTML,/<img|<script|data-tone="success"/);
 });
 await check('a holding copies a plain-text shelf slip for that copy only and reports clipboard failure',async()=>{
  const writes=[],clipboard={writeText:async value=>{writes.push(value)}};
  const ui=createLibraryUI({clipboard,api:async()=>({title:'操作系统',copies:[{location:'南馆三楼',call_no:'TP316',status:'在架'},{location:'北馆',call_no:'TP316-2'}]})});
  const box={hidden:true,dataset:{}};
  await ui.click('library-copies',{dataset:{ctrl:'123'},parentElement:{querySelector:()=>box}});
  assert.equal(box.innerHTML.match(/data-action="library-copy"/g)?.length,2);
  const slip=box.innerHTML.match(/data-slip="([^"]+)"/)[1];
  const button={dataset:{slip}};
  await ui.click('library-copy',button);
  assert.deepEqual(writes,['操作系统\n南馆三楼\n索书号 TP316\n在架']);assert.match(button.textContent,/已复制/);
  clipboard.writeText=async()=>{throw Error('denied')};
  await ui.click('library-copy',button);assert.match(button.textContent,/手动复制/);
 });
 console.log(`${count} library checks passed`);
}finally{globalThis.document=previous}
