import {esc} from './html.mjs';
import {pixelIcon} from './pixel.mjs';
import {courseCalendar,putCourse,schoolDate} from './course-plan.mjs';

const repeats={once:'不重复',weekly:'每周',fortnightly:'每两周'};
const weekday=date=>'周'+'日一二三四五六'[new Date(date).getUTCDay()];
function scheduleLine(c){
 const starts=c.date+' '+weekday(c.date);
 return c.repeat==='once'?starts:starts+' 起 · '+repeats[c.repeat]+'至 '+c.until;
}
function listHTML(plan){
 const rows=plan.toSorted((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
 return `<div class="plan-top"><h2 id="course-heading">${pixelIcon('i-calendar')}本机课表</h2><button type="button" class="quiet" data-close>关闭</button></div>
 <div class="plan-list">${rows.length?rows.map(c=>`<div class="plan-row">
   <div><strong>${esc(c.name)}</strong> ${c.until<schoolDate()?'<small>已结束</small>':''}
    <p>${c.start} – ${c.end}${c.room?'　'+esc(c.room):''}</p>
    <small>${esc(scheduleLine(c))}</small></div>
   <button type="button" data-edit="${esc(c.id)}" aria-label="编辑 ${esc(c.name)} ${c.start}">编辑</button>
  </div>`).join(''):'<p>还没有课次。添加一节课，首页会显示时间和地点。</p>'}</div>
 <div class="actions"><button class="primary" type="button" data-add>${pixelIcon('i-quill')}添加课次</button>
 ${rows.length?'<button type="button" data-calendar>导出日历 .ics</button>':''}</div>`;
}
function editorHTML(c){
 const field=(name,label,type,extra='required')=>`<label>${label}<input type="${type}" name="${name}" value="${esc(c[name])}" ${extra}></label>`;
 return `<form autocomplete="off">
  <div class="plan-top"><h2 id="course-heading">${pixelIcon('i-calendar')}${c.id?'编辑课次':'添加课次'}</h2><button type="button" class="quiet" data-close>取消</button></div>
  ${c.source?`<p class="plan-origin"><strong>学校安排</strong>　${esc(c.source)}</p>`:''}
  <div class="plan-pair">${field('name','课程名','text','maxlength="100" placeholder="例如 线性代数" required')}${field('room','地点（选填）','text','maxlength="100" placeholder="教学楼与教室"')}</div>
  <div class="plan-pair">${field('date','上课日期','date','required min="0001-01-01" max="9999-12-31"')}<label>重复方式<select name="repeat">${Object.entries(repeats).map(([key,label])=>`<option value="${key}" ${key===c.repeat?'selected':''}>${label}</option>`).join('')}</select></label></div>
  <div class="plan-pair plan-time">${field('start','上课','time')}${field('end','下课','time')}</div>
  ${field('until','重复至（含当天）','date','max="9999-12-31"')}
  <small class="plan-summary"></small>
  <p class="plan-error" role="alert"></p>
  <div class="actions"><button class="primary" type="submit">保存到本机课表</button>${c.id?'<button type="button" class="danger quiet" data-remove>删除课次</button>':''}</div>
 </form>`;
}

export function createCourseEditor({getPlan,savePlan,toast}){
 let dialog,saving=false;
 function show(html){
  if(!dialog?.open){
   dialog=document.createElement('dialog');
   dialog.className='course-editor';
   dialog.setAttribute('aria-labelledby','course-heading');
   dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault()});
   dialog.addEventListener('close',event=>event.currentTarget.remove(),{once:true});
   document.body.append(dialog);
  }
  dialog.innerHTML=html;
  dialog.scrollTop=0;
  if(!dialog.open)dialog.showModal();
 }
 function manage(){
  const plan=getPlan();
  show(listHTML(plan));
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.querySelector('[data-add]').onclick=()=>open({},true);
  const download=dialog.querySelector('[data-calendar]');
  if(download)download.onclick=()=>{
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([courseCalendar(plan)],{type:'text/calendar;charset=utf-8'}));
   link.download='本机课表-'+schoolDate()+'.ics';
   link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),2000);
  };
  for(const b of dialog.querySelectorAll('[data-edit]'))b.onclick=()=>open(getPlan().find(c=>c.id===b.dataset.edit),true);
  dialog.querySelector('[data-add]').focus({preventScroll:true});
 }
 function open(seed={},fromList=false){
  const c={date:schoolDate(),repeat:'once',...seed};
  show(editorHTML(c));
  const form=dialog.querySelector('form'),fields=form.elements,status=form.querySelector('.plan-error');
  const back=()=>fromList?manage():dialog.close();
  const remove=form.querySelector('[data-remove]');
  function refresh(){
   const repeat=fields.repeat.value,date=fields.date.value,single=repeat==='once';
   fields.until.disabled=single;
   fields.until.required=!single;
   fields.until.parentElement.hidden=single;
   fields.until.min=date;
   const day=date?weekday(date):'';
   form.querySelector('.plan-summary').textContent=[day,'北京时间','随庭院备份导出'].filter(Boolean).join(' · ');
   status.textContent='';
   if(remove)remove.textContent='删除课次';
  }
  function setBusy(value){
   saving=value;
   for(const field of fields)field.disabled=value;
   if(!value)fields.until.disabled=fields.repeat.value==='once';
  }
  async function persist(next,message){
   setBusy(true);
   try{await savePlan(next);back();toast(message)}
   catch(error){status.textContent=error.message}
   finally{setBusy(false)}
  }
  form.querySelector('[data-close]').onclick=back;
  if(remove)remove.onclick=()=>{
   if(remove.textContent==='删除课次'){
    remove.textContent='确认删除';
    status.textContent='将移除这条安排的所有重复课次，已写的笔记会保留。';
   }else void persist(getPlan().filter(x=>x.id!==c.id),'课次已移除');
  };
  form.addEventListener('input',refresh);
  form.addEventListener('submit',event=>{
   event.preventDefault();
   event.stopPropagation();
   if(saving)return;
   const entry={...Object.fromEntries(new FormData(form)),id:c.id||crypto.randomUUID()};
   try{void persist(putCourse(getPlan(),entry),'已保存到本机课表')}
   catch(error){status.textContent=error.message}
  });
  refresh();
  (c.source?fields.date:fields.namedItem('name')).focus({preventScroll:true});
 }
 return {open,manage};
}
