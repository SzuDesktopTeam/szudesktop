import {schoolDate} from './academic.mjs';
export {schoolDate};

const DAY=86400000;
const cycles={once:0,weekly:7,fortnightly:14};
const dateText=ms=>new Date(ms).toISOString().slice(0,10);
const validDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&dateText(Date.parse(s))===s;
const validTime=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const clean=s=>typeof s==='string'?s.trim():'';

// Only the fields the student confirmed belong in the local plan. Never persist the source row.
function courseFields(input){
 const {id,date,start,end,repeat}=input;
 return {id,name:clean(input.name),room:clean(input.room),date,start,end,repeat,until:repeat==='once'?date:input.until};
}
function issue(c){
 if(typeof c.id!=='string'||!/^[-\w]{1,64}$/.test(c.id))return '课次编号无效';
 if(!c.name||c.name.length>100||c.room.length>100)return '填写课程名，课名和地点各不超过 100 字';
 if(!validDate(c.date))return '请选择上课日期';
 if(!validTime(c.start)||!validTime(c.end)||c.start>=c.end)return '下课时间要晚于上课时间';
 if(!Object.hasOwn(cycles,c.repeat))return '请重新选择重复方式';
 if(!validDate(c.until)||Date.parse(c.until)-Date.parse(c.date)<cycles[c.repeat]*DAY)return '截止日期需包含至少两次课，单次上课请选择「不重复」';
}

export function normalizeCoursePlan(plan){
 if(!Array.isArray(plan))return [];
 const result=[],ids=new Set();
 for(const row of plan){
  if(!row)continue;
  const c=courseFields(row);
  if(!issue(c)&&!ids.has(c.id)){result.push(c);ids.add(c.id)}
 }
 return result;
}

// A repeat is anchored to its first confirmed date, independent of teaching-week or term changes.
function occurrenceFrom(c,day){
 if(day>c.until)return null;
 if(day<=c.date)return c.date;
 const interval=cycles[c.repeat]*DAY;
 if(!interval)return null;
 const first=Date.parse(c.date),next=first+Math.ceil((Date.parse(day)-first)/interval)*interval;
 return next<=Date.parse(c.until)?dateText(next):null;
}

export function putCourse(plan,entry){
 const c=courseFields(entry),problem=issue(c);
 if(problem)throw Error(problem);
 for(const other of plan){
  if(other.id===c.id||other.name!==c.name||other.start!==c.start)continue;
  const first=c.date>other.date?c.date:other.date;
  // One-time, weekly and fortnightly patterns repeat within 14 days.
  for(const offset of [0,7]){
   const day=dateText(Date.parse(first)+offset*DAY);
   if(occurrenceFrom(other,day)===day&&occurrenceFrom(c,day)===day)throw Error('这门课在同一时间已有安排，可直接编辑原课次');
  }
 }
 return [...plan.filter(x=>x.id!==c.id),c];
}

export function upcomingClasses(plan,now=Date.now()){
 const today=schoolDate(+now),tomorrow=dateText(Date.parse(today)+DAY);
 const list=[];
 for(const c of plan){
  const pastEnd=Date.parse(today+'T'+c.end+':00+08:00')<=now;
  const date=occurrenceFrom(c,pastEnd?tomorrow:today);
  if(!date)continue;
  const remaining=Date.parse(date+'T'+c.start+':00+08:00')-now;
  list.push({...c,date,key:c.id+'@'+date,ongoing:remaining<=0,minutesUntil:Math.max(0,Math.ceil(remaining/60000))});
 }
 return list.sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start));
}
export function nextClass(plan,now){
 return upcomingClasses(plan,now)[0]||null;
}
export function todayNextClass(plan,now=Date.now()){
 const c=nextClass(plan,now);
 return c?.date===schoolDate(+now)?c:null;
}

// Some graduate records expose exact clock times, some expose period numbers only.
function clock(raw){
 const parts=/^(\d{1,2}):([0-5]\d)(?::00)?$/.exec(clean(raw));
 const hhmm=parts?parts[1].padStart(2,'0')+':'+parts[2]:'';
 return validTime(hhmm)?hhmm:'';
}
export function schoolSeed(row){
 const source=row.arrangement||[row.day&&'周'+'一二三四五六日'[row.day-1],row.weeks,row.start&&('第 '+row.start+(row.end!==row.start?'–'+row.end:'')+' 节')].filter(Boolean).join(' · ');
 return {name:row.name,room:row.room||'',start:clock(row.time_start),end:clock(row.time_end),date:'',source:source||'请核对学校公布的上课日期和时间'};
}

// A series keeps the same UID when the class changes rooms or times.
export function courseCalendar(plan,now=Date.now()){
 const stamp=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');
 const text=s=>s.replace(/([\\;,])/g,'\\$1').replace(/\r\n?|\n/g,'\\n');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//szuDesktop//Local Timetable//ZH','CALSCALE:GREGORIAN'];
 for(const c of plan){
  const at=time=>stamp(c.date+'T'+time+':00+08:00');
  lines.push('BEGIN:VEVENT','UID:course-'+c.id+'@szudesktop.local','DTSTAMP:'+stamp(now),
   'DTSTART:'+at(c.start),'DTEND:'+at(c.end),'SUMMARY:'+text(c.name));
  if(c.room)lines.push('LOCATION:'+text(c.room));
  const days=cycles[c.repeat];
  if(days){
   const count=1+Math.floor((Date.parse(c.until)-Date.parse(c.date))/(days*DAY));
   lines.push('RRULE:FREQ=WEEKLY;INTERVAL='+(days/7)+';COUNT='+count);
  }
  lines.push('END:VEVENT');
 }
 lines.push('END:VCALENDAR');
 // Fold at 75 UTF-8 octets, counting the continuation space as one.
 const encoder=new TextEncoder();
 return lines.map(line=>{
  let value='',bytes=0;
  for(const ch of line){
   const width=encoder.encode(ch).length;
   if(bytes+width>75){value+='\r\n ';bytes=1}
   value+=ch;bytes+=width;
  }
  return value;
 }).join('\r\n')+'\r\n';
}
