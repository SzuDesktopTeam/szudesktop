import {HOME_SKIN_DETAILS,homeSkinDetails} from './home-skins.mjs';
import {esc} from './html.mjs';

const ROOMS={study:'学习书屋',services:'校园服务',network:'校园网',garden:'荔枝庭院',settings:'设置'};

// All rooms look out onto the same selected campus. The window is the only
// scene host on a business page, so the existing renderer lifecycle is reused.
// sprite and right are trusted markup produced by the host application.
export function campusRoomHeader({page,title,description='',skin='pixel',right='',sprite=()=>''}={}){
 const name=esc(title||ROOMS[page]||ROOMS.study);
 const selected=Object.hasOwn(HOME_SKIN_DETAILS,skin)?skin:'pixel';
 const scenery=homeSkinDetails(selected);
 const landscape=selected==='pixel'?'':`<div class="home-scene campus-room-scene" data-home-scene="${selected}" role="img" aria-label="${esc(scenery.description)}"><p class="scene-loading" role="status">窗外的荔园正在展开…</p></div>`;
 return `<header class="campus-room pagehead" data-room="${esc(page)}">
  <div class="room-banner"><div class="campus-room-copy"><div class="campus-room-location"><button type="button" data-action="navigate" data-page="home" aria-label="回到今日">${sprite('i-cottage','item-icon')}今日</button><span aria-hidden="true">/</span><span>${name}</span></div><h1>${name}</h1>${page==='network'?`<p class="muted">${esc(description)}</p>`:''}</div>
  <div class="campus-room-window" aria-hidden="true">${landscape}</div></div>
  ${right?`<div class="campus-room-actions">${right}</div>`:''}
 </header>`;
}

// Scene shortcuts are ordinary, focusable HTML controls. The same routes remain
// available in the persistent navigation; scenery never gates a useful action.
export function campusSceneLinks({sprite=()=>''}={}){
 return `<div class="campus-scene-links" role="group" aria-label="庭院里的去处">
  <button type="button" class="campus-scene-link" data-action="diagnoseNow"><span class="scene-link-icon">${sprite('i-signal')}</span><strong>校园网诊断</strong></button>
  <button type="button" class="campus-scene-link" data-action="navigate" data-page="services" data-tab="notices"><span class="scene-link-icon">${sprite('i-sign')}</span><strong>学校公告</strong></button>
  <button type="button" class="campus-scene-link" data-action="navigate" data-page="services" data-tab="spaces"><span class="scene-link-icon">${sprite('i-book')}</span><strong>自习空间</strong></button>
 </div>`;
}
