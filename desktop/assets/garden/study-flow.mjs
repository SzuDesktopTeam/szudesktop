import {act,dayKey} from './engine.mjs';
import {esc} from './html.mjs';

export function tomorrow(now=Date.now()){
 const date=new Date(now);date.setDate(date.getDate()+1);return dayKey(date);
}

export function scheduleTask(state,action,focus=false,now=Date.now()){
 const next=act(state,action,now);
 return focus?act(next,{type:'focusStart',todoId:action.id,minutes:25},now):next;
}

export function showReviewEnd(task){
 if(!task||task.done||task.archived||task.source?.type!=='note')return;
 const dialog=document.createElement('dialog');
 dialog.className='todo-source-dialog review-end';
 dialog.setAttribute('aria-labelledby','review-end-title');
 const id=esc(task.id);
 dialog.innerHTML=`<form method="dialog"><p class="eyebrow">专注已记录</p><h2 id="review-end-title">这个问题解决了吗？</h2><p class="review-question">${esc(task.text)}</p><div class="actions">
 <button type="button" class="primary" data-action="todoToggle" data-id="${id}">弄懂了</button>
 <button type="button" data-action="reviewTomorrow" data-id="${id}">明天再看</button>
 <button type="button" data-action="todoSource" data-id="${id}">回到笔记</button>
 <button class="quiet" type="submit">稍后决定</button></div></form>`;
 dialog.addEventListener('click',e=>{if(e.target.closest('[data-action]'))dialog.close()});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);dialog.showModal();
}

// Keep the same page for an occurrence, even if its title or notebook changes.
export function prepareLecture(book,lesson,newId,template,now=Date.now()){
 const found=book.notes.find(n=>!n.deletedAt&&n.lessonKey===lesson.key);
 if(found)return {note:found};
 const course=book.courses.find(c=>c.name===lesson.name);
 const newCourse=course?null:{id:newId(),name:lesson.name};
 const note={id:newId(),courseId:(course||newCourse).id,lessonKey:lesson.key,
  title:lesson.name+' · '+lesson.date.slice(5).replace('-','/')+' '+lesson.start,
  body:template,createdAt:now,updatedAt:now};
 return {note,newCourse,create:true};
}
