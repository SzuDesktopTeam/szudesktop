import assert from 'node:assert/strict';
import {courseCalendar,nextClass,normalizeCoursePlan,putCourse,schoolSeed,todayNextClass} from './assets/garden/course-plan.mjs';
import {createSchoolUI} from './assets/garden/school.mjs';

const example={id:'a',name:'线性代数',room:'H3-201',date:'2026-12-07',start:'10:00',end:'11:40',repeat:'weekly',until:'2026-12-28'};
const lesson=(day,time='09:45:00')=>Date.parse('2026-12-'+day+'T'+time+'+08:00');
const plan=putCourse([],{...example,teacher:'只在学校课表显示',source:'不写入本机',name:' 线性代数 '});
assert.deepEqual(plan,[example]);
assert.deepEqual(normalizeCoursePlan(undefined),[]);
assert.deepEqual(normalizeCoursePlan([null,example,example,{...example,id:'bad',date:'2026-02-30'}]),[example]);
assert.throws(()=>putCourse(plan,{...example,start:'11:40'}),/下课时间/);
assert.throws(()=>putCourse(plan,{...example,end:'24:00'}),/下课时间/);
assert.throws(()=>putCourse(plan,{...example,until:'2026-12-12'}),/至少两次/);
assert.equal(nextClass(plan,lesson('07')).minutesUntil,15);
assert.equal(nextClass(plan,lesson('07','09:59:59')).minutesUntil,1);
assert.equal(nextClass(plan,lesson('07','10:00:00')).ongoing,true);
assert.equal(nextClass(plan,lesson('07','10:50:00')).key,'a@2026-12-07');
assert.equal(todayNextClass(plan,lesson('07','11:40:00')),null);
assert.equal(nextClass(plan,lesson('07','11:40:00')).key,'a@2026-12-14');
assert.equal(nextClass(plan,lesson('28')).date,'2026-12-28');
assert.equal(nextClass(plan,lesson('28','11:40:00')),null);
assert.equal(todayNextClass(plan,Date.parse('2026-12-06T15:59:00Z')),null);
assert.equal(todayNextClass(plan,Date.parse('2026-12-06T16:00:00Z')).minutesUntil,600);
assert.equal(nextClass(putCourse(plan,{...example,room:'新教室'}),lesson('07')).room,'新教室');
const once={...example,id:'b',date:'2026-12-14',repeat:'once'};
assert.throws(()=>putCourse(plan,once),/已有安排/);
const earlier=putCourse(plan,{...once,start:'08:00',end:'09:40'});
assert.equal(earlier[1].until,once.date);
assert.equal(nextClass(earlier,lesson('14','07:00:00')).id,'b');
assert.equal(nextClass(earlier,lesson('14')).id,'a');
const alt={...example,repeat:'fortnightly'};
assert.equal(nextClass([alt],lesson('14')).date,'2026-12-21');
assert.equal(putCourse([alt],{...alt,date:'2026-12-14',id:'b'}).length,2);
assert.throws(()=>putCourse([alt],{...example,id:'b',date:'2026-12-14'}),/已有安排/);
assert.equal(nextClass([{...alt,date:'2026-12-28',until:'2027-03-01'}],Date.parse('2027-01-01T05:00:00Z')).date,'2027-01-11');

const ics=courseCalendar([...earlier,{...alt,id:'c',room:'教室,\\;\n'+('小组📝'.repeat(17))}],lesson('07'));
assert.equal(ics.match(/BEGIN:VEVENT/g).length,3);
assert.equal(ics.match(/RRULE:/g).length,2);
assert.match(ics,/DTSTAMP:20261207T014500Z\r\nDTSTART:20261207T020000Z\r\nDTEND:20261207T034000Z/);
assert.match(ics,/RRULE:FREQ=WEEKLY;INTERVAL=1;COUNT=4/);
assert.match(ics,/RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=2/);
assert.ok(ics.replace(/\r\n /g,'').includes('LOCATION:教室\\,\\\\\\;\\n'+('小组📝'.repeat(17))));
for(const line of ics.split('\r\n'))assert.ok(Buffer.byteLength(line)<=75);
const edited=courseCalendar([{...example,room:'教学楼 2'}],lesson('08'));
assert.equal(ics.match(/UID:.+/)[0],edited.match(/UID:.+/)[0]);
assert.equal(new Set(ics.match(/UID:.+/g)).size,3);
assert.ok(ics.endsWith('END:VCALENDAR\r\n'));

// Carry clock times across only when the school supplies them explicitly.
const graduate={name:'研究方法',day:3,weeks:'1–16 周',room:'教室 A',start:3,end:4,time_start:'9:30:00',time_end:'11:20'};
const undergraduate={name:'数学分析',arrangement:'周二第 3–4 节 <测试>'};
assert.deepEqual(schoolSeed(graduate),{name:graduate.name,room:'教室 A',start:'09:30',end:'11:20',date:'',source:'周三 · 1–16 周 · 第 3–4 节'});
assert.equal(schoolSeed(undergraduate).start,'');
assert.equal(schoolSeed({...graduate,time_start:'第 3 节'}).start,'');

const calls=[];
globalThis.document={getElementById:()=>null,querySelector:()=>null};
const school=createSchoolUI({toast(){},courseEditor:{open:seed=>calls.push(seed),manage:()=>calls.push('manage')},
 api:async path=>path.includes('undergrad')?{courses:[undergraduate]}:{entries:[graduate],unscheduled:[]}});
assert.match(school.planCard([]),/手动添加/);
const agenda=school.planCard([{...example,name:'<课>',id:'b',start:'11:00'},example],lesson('07'));
assert.match(agenda,/a@2026-12-07[\s\S]*&lt;课&gt;[\s\S]*b@2026-12-07/);
assert.match(agenda,/管理与导出/);
assert.equal((agenda.match(/data-action="school-plan-day"/g)||[]).length,7);
assert.match(agenda,/2026-12-07，今天，待上或进行中 2 节/);
assert.match(school.planCard(plan,lesson('07','11:40:00')),/2026-12-07，今天，待上或进行中 0 节/);
assert.match(school.planCard(plan,lesson('27')),/2026-12-28，周一，待上或进行中 1 节/);
assert.match(school.planCard(plan,lesson('27')),/2027-01-02，周六/);
await school.click('school-plan-add');
await school.click('school-plan-list');
assert.deepEqual(calls,[undefined,'manage']);
for(const [source,row] of [['graduate',graduate],['undergrad',undergraduate]]){
 await school.click(source==='graduate'?'school-read':'school-undergrad');
 assert.match(school.timetableCard(source),/加入本机课表/);
 await school.click('school-plan-use',{dataset:{source,index:'0'}});
 assert.deepEqual(calls.at(-1),schoolSeed(row));
}
console.log('PASS 本机课表 · 校验、重复课次、时区、截止时间、冲突、学校课表确认入口、ICS 导出');
