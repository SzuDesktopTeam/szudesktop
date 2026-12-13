import {pixelIcon} from './pixel.mjs';
import {esc} from './html.mjs';
import {dayKey} from './engine.mjs';
import {nextClass,schoolDate} from './course-plan.mjs';

const timeCN=stamp=>new Date(stamp+8*3600000).toISOString().slice(11,16);
const shortDate=date=>Number(date.slice(5,7))+' 月 '+Number(date.slice(8))+' 日';
const courseButton=(c,label)=>`<button class="primary" data-action="scheduledLecture" data-key="${esc(c.key)}">${label}</button>`;

export function todayPlan(state,now=Date.now()){
 const day=schoolDate(now),today=dayKey(now);
 const lesson=nextClass(state.preferences.coursePlan||[],now);
 const due=state.todos.filter(t=>!t.done&&!t.archived&&t.date&&t.date<=today)
  .sort((a,b)=>a.date.localeCompare(b.date)||b.createdAt-a.createdAt);
 const study=state.reminders.filter(r=>r.end>now&&(r.start<=now||schoolDate(r.start)===day)).sort((a,b)=>a.start-b.start)[0];
 return {lesson,due,study,day,today};
}

export function todayLetter({state,returning,now=Date.now()}){
 const {lesson:c,due,study,day,today}=todayPlan(state,now);
 const focus=state.game.focus,task=due[0],scheduled=state.preferences.coursePlan?.length;
 const greeting=state.profile.name?esc(state.profile.name)+'，你好':'深圳大学 · 文山湖';
 const toFocus='<button class="primary" data-action="navigate" data-page="study" data-tab="focus">继续我的专注 →</button>';
 const lessonTime=c&&`<span>${pixelIcon('i-clock')}${c.start} – ${c.end}</span>${c.room?'<span>'+pixelIcon('i-sign')+esc(c.room)+'</span>':''}`;
 const further=c&&c.date!==day;
 const showLesson=c&&!further&&(c.ongoing||c.minutesUntil<=60||!task);
 const showStudy=study&&!focus&&(!showLesson||(!c.ongoing&&timeCN(study.start)<c.start))&&(study.start-now<=3600000||(!task&&!showLesson));
 let label,title,detail,primary,secondary='',also='';
 if(focus){
  const ended=focus.end<=now;
  label=ended?'已完成 · '+focus.duration+' 分钟':'专注中 · '+focus.duration+' 分钟';
  title=ended?'休息一下吧':'这一段时间，<br>留给眼前的事。';
  detail=focus.task?esc(focus.task):ended?'回书屋领取今天的成长。':'荔园的事，等你回来。';
  primary=ended?'<button class="primary" data-action="focusClaim">领取专注奖励</button>':toFocus;
 }else if(showStudy){
  label=study.start<=now?'自习中':'今天的自习';title=esc(study.place);
  detail=timeCN(study.start)+' – '+(schoolDate(study.start)===schoolDate(study.end)?'':'次日 ')+timeCN(study.end);
  primary='<button class="primary" data-action="campus-reminder-ics" data-id="'+esc(study.id)+'">导出到日历</button>';
  secondary='<button class="quiet" data-action="navigate" data-page="services" data-tab="spaces">自习提醒</button>';
 }else if(showLesson){
  label=c.ongoing?'正在上课':c.minutesUntil<60?'下一节 · '+c.minutesUntil+' 分钟后':'今天的下一节课';
  title=esc(c.name);detail=lessonTime;
  primary=courseButton(c,'打开课堂笔记　→');
 }else if(task){
  const note=task.source?.type==='note';
  label=task.date<today?'待补 · '+shortDate(task.date):note?'今天复习':'今天要做';
  title=esc(task.text);detail=task.source?esc(task.source.title):'还有 '+due.length+' 件小事等你完成';
  primary='<button class="primary" data-action="focusStart" data-minutes="25" data-todo-id="'+esc(task.id)+'">专注这件事 · 25 分钟</button>';
  secondary=note?'<button class="quiet" data-action="todoSource" data-id="'+esc(task.id)+'">回到原句</button>':task.source?.type==='notice'?'<a class="button quiet" target="_blank" rel="noopener noreferrer" href="'+esc(task.source.url)+'">公告原文 ↗</a>':'';
 }else if(c){
  label='下次上课 · '+shortDate(c.date);title=esc(c.name);detail=lessonTime;
  primary=courseButton(c,'写预习笔记　→');
 }else{
  label=greeting;title=returning?'欢迎回来，<br>今天想做什么？':'在荔园，<br>过好每一天。';
  detail=returning?(scheduled?'近期没有安排课程。':'添加课程后，上课前就能在这里打开笔记。'):'先专注一会儿，结束后可领 5 枚荔枝币。';
  primary=returning?'<button class="primary" data-action="navigate" data-page="study" data-tab="notes">去我的书桌 →</button>':'<button class="primary" data-action="focusStart" data-minutes="5">开始 5 分钟</button>';
 }
 if(c&&(focus||showStudy||(!showLesson&&task)))also=`<button data-action="scheduledLecture" data-key="${esc(c.key)}">${further?shortDate(c.date)+' ':''}${c.start} · ${esc(c.name)} →</button>`;
 else if(task&&(showLesson||showStudy||focus))also=`<button data-action="navigate" data-page="study" data-tab="focus">待完成 ${due.length} 项 →</button>`;
 else if(study&&!showStudy)also=`<button data-action="navigate" data-page="services" data-tab="spaces">${timeCN(study.start)} 自习 · ${esc(study.place)} →</button>`;
 return `<div class="home-letter"><p class="eyebrow">${pixelIcon(focus?'i-clock':showStudy?'i-book':showLesson?'i-calendar':task?'i-quill':'f-lychee')}${label}</p><h1 id="home-title">${title}</h1><p class="home-description">${detail}</p><div class="actions">${primary}${secondary}</div><p class="home-local"><button data-action="${scheduled?'manageCourses':'addCourse'}">${scheduled?'管理课表':'＋ 添加课程'}</button>${also||'<button data-action="navigate" data-page="study" data-tab="timetable">学校课表</button>'}</p></div>`;
}

// Only update the paper panel, never the scene, drafts or the running timer.
export function tickToday(slot,state,returning,now=Date.now()){
 const tick=Math.floor(now/60000)+'-'+Boolean(state.game.focus&&state.game.focus.end<=now);
 if(slot.dataset.tick===tick)return;
 const markup=todayLetter({state,returning,now});
 if(slot.dataset.tick&&slot.dataset.markup!==markup){
  const action=slot.contains(document.activeElement)&&document.activeElement.dataset.action;
  slot.innerHTML=markup;
  if(action)slot.querySelector('[data-action="'+action+'"]')?.focus({preventScroll:true});
 }
 if(slot.dataset.tick){
  const rail=slot.closest('main')?.querySelector('.home-day-summary');
  if(rail){
   const current=rail.querySelector('[data-home-ready]')?.textContent||'0';
   const summary=todaySummary(state,Number(current),now);
   if(rail.outerHTML!==summary&&!rail.contains(document.activeElement))rail.outerHTML=summary;
  }
 }
 slot.dataset.tick=tick;slot.dataset.markup=markup;
}

export function todaySummary(state,ready,now=Date.now()){
 const {due,study}=todayPlan(state,now);
 const item=(icon,action,text,detail,attr='')=>`<button data-action="navigate" ${action}>${pixelIcon(icon)}<span>${detail}</span><strong${attr}>${text}</strong></button>`;
 return `<div class="home-day-summary" aria-label="我的日常记录">
  ${item('i-scroll','data-page="study" data-tab="focus"',due.length,'今日待办')}
  ${study?item('i-book','data-page="services" data-tab="spaces"',timeCN(study.start),'自习 · '+esc(study.place)):item('i-clock','data-page="study" data-tab="focus"',state.game.stats.minutes+'<small> 分</small>','累计专注')}
  ${item('i-seed','data-page="garden" data-tab="farm"',ready,'等待收获',' data-home-ready=""')}
 </div>`;
}
