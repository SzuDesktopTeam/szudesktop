import {pixelIcon} from './pixel.mjs';
import {esc} from './html.mjs';
import {schoolDate,schoolSeed,upcomingClasses} from './course-plan.mjs';
const official='https://ehall.szu.edu.cn/yjsxk';
const schoolIcons={challenge:'i-key',read:'i-book',clear:'i-shield',undergrad:'i-book','plan-add':'i-quill','plan-list':'i-calendar'};
const action=(label,key,extra='')=>`<button data-action="school-${key}" ${extra}>${pixelIcon(schoolIcons[key])}${label}</button>`;

const useCourse=(source,index)=>`<button type="button" class="quiet" data-action="school-plan-use" data-source="${source}" data-index="${index}">${pixelIcon('i-calendar')}加入本机课表</button>`;
export function timetableHTML(data){
 if(!data)return '<p class="empty">登录后点击「读取我的课表」，从学校系统获取当前学期安排。</p>';
 const days=['','周一','周二','周三','周四','周五','周六','周日'];
 const groups=days.slice(1).map((day,i)=>({day,entries:data.entries.filter(x=>x.day===i+1)})).filter(x=>x.entries.length);
 return `<p class="notice">${esc(data.round||data.term)} · 读取于 ${esc(new Date(data.fetched_at).toLocaleString('zh-CN'))}</p>${groups.length?`<div class="timetable-days">${groups.map(group=>`<section class="timetable-day"><h3>${group.day}</h3>${group.entries.map(x=>`<article class="timetable-course"><span class="badge" data-tone="info">第 ${x.start}${x.end!==x.start?'–'+x.end:''} 节</span><h4>${esc(x.name)}</h4><p>${esc(x.weeks||'周次以学校通知为准')}</p><p>${esc(x.room||'教室待定')}${x.teacher?' · '+esc(x.teacher):''}</p>${x.class?`<small>${esc(x.class)}</small>`:''}${x.scheme?`<small>${esc(x.scheme)}</small>`:''}${useCourse('graduate',data.entries.indexOf(x))}</article>`).join('')}</section>`).join('')}</div>`:'<p class="empty">学校当前学期没有返回已排定的课程。</p>'}${data.unscheduled.length?`<h3>已选 · 待安排时间</h3><ul class="timetable-pending">${data.unscheduled.map(x=>`<li><strong>${esc(x.name)}</strong>${x.code?' · '+esc(x.code):''}</li>`).join('')}</ul>`:''}<small>调课与考试安排请以官方系统为准。</small>`;
}

export function createSchoolUI({api,toast,courseEditor,getPlan}){
 let logged=false,challenge='',image='',message='',error='',data=null,busy=false,undergrad=null,undergradError='',undergradBusy=false;
 function status(){return `<p role="status" data-tone="${error?'error':busy?'info':logged?'success':'muted'}" class="notice ${error?'error':logged?'ok':''}">${esc(error||message||(logged?'研究生教务已登录 · 关闭应用即清除':'尚未登录研究生教务。登录后到「我的课表」读取。'))}</p>`}
 function queryResult(){return error||busy?'':timetableHTML(data)}
 function loginCard(){if(globalThis.szuDesktop?.openSchool)return '';return `<section class="card span" id="school-account"><div class="card-head"><h2 class="icon-heading tone-info">${pixelIcon('i-key','heading-icon')}研究生教务登录</h2></div><p class="muted">使用研究生选课系统的学号和密码。校园网登录与这里分开；不保存密码、不自动选课或退课。</p><div id="school-status">${status()}</div><details id="school-login-details" ${logged?'':'open'}><summary>${logged?'切换账号 / 重新登录':'登录研究生教务'}</summary><form id="school-login-form" autocomplete="off"><div class="grid"><div><label for="school-account-input">学号</label><input id="school-account-input" name="username" autocomplete="off" maxlength="80" required placeholder="输入学号，默认不回填"></div><div><label for="school-password">教务密码</label><input id="school-password" name="password" type="password" autocomplete="new-password" maxlength="128" required placeholder="仅用于本次登录"></div></div><div id="school-captcha">${captchaHTML()}</div><div class="actions"><button type="submit" class="primary" ${!challenge||busy?'disabled':''}>${pixelIcon('i-key')}登录教务</button>${action('获取 / 更换验证码','challenge','type="button"')}</div></form></details><div class="actions">${action('清除本次登录','clear',logged?'':'disabled')}<a class="button quiet" href="${official}" target="_blank" rel="noopener noreferrer">学校原页面 ↗</a></div></section>`}
 function planCard(plan,now=Date.now()){
  return `<section class="card plan-agenda"><div class="card-head"><h2 class="icon-heading">${pixelIcon('i-book','heading-icon')}本机课表</h2></div><div class="plan-days">${agenda(plan,now)}</div></section>`;
 }
 function agenda(plan,now,selected=''){
  const upcoming=upcomingClasses(plan,now);
  const days=Array.from({length:7},(_,i)=>{
   const date=schoolDate(+now+i*86400000);
   const weekday=i?'周'+'日一二三四五六'[new Date(date).getUTCDay()]:'今天';
   const count=upcoming.filter(c=>c.date===date).length;
   const label=`${date}，${weekday}，待上或进行中 ${count} 节`;
   return `<button type="button" data-action="school-plan-day" data-date="${date}" aria-pressed="${selected===date}" aria-label="${label}" title="${label}" ${i?'':'aria-current="date"'}><span>${weekday}</span><b>${+date.slice(8)}</b>${count?'<i></i>':''}</button>`;
  }).join('');
  const lessons=selected?upcoming.filter(c=>c.date===selected):upcoming.slice(0,3);
  const rows=lessons.map(c=>{
   const day=c.ongoing?'上课中':c.date===schoolDate(now)?'今天':c.date.slice(5).replace('-','/');
   return `<div class="plan-upcoming"><time datetime="${c.date}T${c.start}+08:00">${day}<b>${c.start}</b></time><div><strong>${esc(c.name)}</strong><small>${c.start} – ${c.end}　${esc(c.room)}</small></div><button class="quiet" data-action="scheduledLecture" data-key="${esc(c.key)}">记笔记 →</button></div>`;
  }).join('');
  const empty=selected?'这天没有待上的课。':'还没有近期课次。手动添加，或从下方学校课表选一节课。';
  return `<div class="plan-week" role="group" aria-label="未来七天的课程">${days}</div>
   <div class="plan-caption"><span>${selected?selected.slice(5).replace('-','/')+' 的课程':'最近课次'}</span>${selected?action('查看最近课次','plan-day','class="quiet"'):'<span>有圆点的日期还有课</span>'}</div>
   ${rows||`<p class="muted">${empty}</p>`}
   <div class="actions">${action(selected?'添加当日课程':'手动添加','plan-add',selected?`data-date="${selected}"`:'')}${plan.length?action('管理与导出','plan-list'):''}</div>`;
 }
 function timetableCard(level='undergrad'){
  const graduate=`<h3>研究生 · 本学期课表</h3><div class="actions">${action('读取我的课表','read',logged?'':'disabled')}</div><p class="muted" id="school-timetable-hint">${logged?'已登录研究生教务，可以直接读取。':'需要先完成研究生教务登录；读取的是当前选课学期。'}</p><div id="school-query-status" aria-live="polite">${status()}</div><div id="school-timetable" aria-live="polite">${queryResult()}</div>`;
  const ug=`<h3>本科 · 本学期课表</h3><p class="muted">${globalThis.szuDesktop?.openSchool?'在上方学校登录中选择「本科课表」，登录后读取本次会话。':'本科使用统一身份认证；可先在「成绩与绩点」的备用登录完成认证，再回到这里读取。'}</p><div class="actions"><a class="button quiet" href="https://ehall.szu.edu.cn/jwapp/sys/wdkb/*default/index.do" target="_blank" rel="noopener noreferrer">学校本科课表 ↗</a></div><label for="undergrad-term">学期（留空查询当前学期）</label><input id="undergrad-term" maxlength="11" placeholder="例如 2026-2027-1"><div class="actions">${action(undergradBusy?'正在读取课表…':'读取本科个人课表','undergrad',undergradBusy?'disabled':'')}</div><div id="undergrad-timetable" aria-live="polite">${undergradHTML()}</div>`;
  return `<section class="card span" id="school-timetable-card"><div class="card-head"><h2 class="icon-heading tone-info">${pixelIcon('i-book','heading-icon')}学校课表</h2></div><p class="muted">学校课表只在本次运行中显示，确认添加的课次会保留在本机。</p>${level==='graduate'?graduate:ug}<details class="school-help"><summary>读取范围与状态说明</summary><p>本科与研究生账号权限分别核验。当前真实非空课表仍待完整验收；学校未排课、账号无权限和读取失败会分别显示。不会自动选课或退课。</p></details></section>`;
 }
 function undergradHTML(){if(undergradBusy)return '<p class="notice" role="status">正在读取学校本科课表，请稍候…</p>';if(undergradError)return `<p class="notice error" role="status">${esc(undergradError)}</p>`;return undergradTimetableHTML(undergrad)}
 function captchaHTML(){return image?`<label for="school-verification">学校验证码</label><div class="school-captcha-row"><img src="${esc(image)}" width="160" height="50" alt="学校登录验证码"><input id="school-verification" name="captcha" maxlength="10" required autocomplete="off" placeholder="输入图片中的字符"></div>`:'<p class="muted">先获取学校验证码，再填写登录信息。</p>'}
 function paint(){const ugButton=document.querySelector('[data-action="school-undergrad"]');if(ugButton){ugButton.disabled=undergradBusy;ugButton.innerHTML=pixelIcon('i-book')+(undergradBusy?'正在读取课表…':'读取本科个人课表')}const ug=document.getElementById('undergrad-timetable');if(ug)ug.innerHTML=undergradHTML();for(const id of ['school-status','school-query-status']){const el=document.getElementById(id);if(el)el.innerHTML=status()}const result=document.getElementById('school-timetable');if(result)result.innerHTML=queryResult();for(const key of ['read','clear']){const b=document.querySelector(`[data-action="school-${key}"]`);if(b)b.disabled=(key==='clear'?(!logged&&!challenge):!logged)||busy}const hint=document.getElementById('school-timetable-hint');if(hint)hint.textContent=logged?'已登录研究生教务，可以直接读取。':'需要先在上方完成研究生教务登录；读取的是当前选课学期。';const submit=document.querySelector('#school-login-form button[type=submit]');if(submit)submit.disabled=!challenge||busy}
 async function load(){try{const result=await api('/api/academic/session');logged=result.authenticated;if(!logged)data=null;error=''}catch(e){logged=false;error=e.message}paint()}
 async function click(a,button){
  if(['campus-session-save','campus-session-clear'].includes(a)){undergrad=null;undergradError='';paint()}
  if(!a.startsWith('school-'))return false;
  if(a==='school-plan-day'){
   const panel=button.closest('.plan-days');
   const date=button.dataset.date;
   const selected=button.getAttribute('aria-pressed')==='true'?'':date;
   panel.innerHTML=agenda(getPlan(),Date.now(),selected);
   panel.querySelector(date?`[data-date="${date}"]`:'[aria-current="date"]').focus({preventScroll:true});
   return true;
  }
  if(a==='school-plan-add'){const date=button?.dataset.date;courseEditor.open(date?{date}:undefined);return true}
  if(a==='school-plan-list'){courseEditor.manage();return true}
  if(a==='school-plan-use'){
   const {source,index}=button.dataset;
   const row=source==='graduate'?data?.entries[index]:undergrad?.courses[index];
   if(!row)throw Error('课表已更新，请重新选择课次');
   courseEditor.open(schoolSeed(row));return true;
  }
  if(a==='school-undergrad'){if(undergradBusy)return true;undergrad=null;undergradError='';undergradBusy=true;paint();try{undergrad=await api('/api/academic/undergrad/timetable?term='+encodeURIComponent(document.getElementById('undergrad-term')?.value||''))}catch(e){undergradError=e.message}finally{undergradBusy=false;paint()}return true;}
  busy=true;error='';paint();
  try{
   if(a==='school-challenge'){
    logged=false;data=null;challenge='';image='';message='正在向学校获取验证码…';paint();const box=document.getElementById('school-captcha');if(box)box.innerHTML=captchaHTML();
    const result=await api('/api/academic/challenge',{});challenge=result.challenge;image=result.image;message=result.message;
    const el=document.getElementById('school-captcha');if(el)el.innerHTML=captchaHTML();
   }else if(a==='school-read'){
    data=null;message='正在读取学校课表…';paint();data=await api('/api/academic/timetable');message='课表已从学校系统读取';
   }else if(a==='school-clear'){
    await api('/api/academic/session',undefined,'DELETE');logged=false;challenge='';image='';data=null;message='已清除本次教务登录';document.getElementById('school-login-form')?.reset();const el=document.getElementById('school-captcha');if(el)el.innerHTML=captchaHTML();
   }
  }catch(e){error=e.message;if(e.code===401||e.code===409)logged=false}
  finally{busy=false;paint()}
  return true;
 }
 async function submit(form,values){
  if(form.id!=='school-login-form')return false;
  busy=true;error='';data=null;message='正在登录学校教务…';paint();
  try{const result=await api('/api/academic/login',{...values,challenge});logged=!!result.authenticated;message=result.message;form.reset();const details=document.getElementById('school-login-details');if(details)details.open=false;toast('教务登录成功，可以读取课表了')}
  catch(e){logged=false;error=e.message}
  finally{values.password='';const pwd=document.getElementById('school-password');if(pwd)pwd.value='';challenge='';image='';const el=document.getElementById('school-captcha');if(el)el.innerHTML=captchaHTML();busy=false;paint()}
  return true;
 }
 function reset(){logged=false;data=null;undergrad=null;undergradError='';error='';message='';paint()}
 return {loginCard,planCard,timetableCard,load,click,submit,sync:paint,reset};
}

export function undergradTimetableHTML(data){
 if(!data)return '<p class="empty">本科课表尚未读取。</p>';
 return `<p class="notice">${esc(data.term)} · ${data.courses.length} 门课程 · ${esc(new Date(data.fetched_at).toLocaleString('zh-CN'))}</p>${data.courses.length?`<div class="timetable-days">${data.courses.map((c,index)=>`<article class="timetable-course"><h4>${esc(c.name)}</h4><p>${esc(c.teacher||'教师未提供')}</p><p class="undergrad-arrangement">${esc(c.arrangement||'学校未提供时间地点')}</p><small>${esc(c.code)}${c.class?' · '+esc(c.class):''}</small>${useCourse('undergrad',index)}</article>`).join('')}</div>`:'<p class="empty">学校该学期返回空课表，请结合学期和官方系统核对。</p>'}`;
}
