// A shared campus environment: home landscape and every room look out onto it.
export const HOME_SKIN_DETAILS={
 pixel:{name:'像素庭院',note:'熟悉的小据点',caption:'深圳大学 · 文山湖',description:'像素校园与陪伴伙伴'},
 lake:{name:'荔湖晴昼',note:'湖风与树影',caption:'荔湖晴昼 · 把课间留给湖风',description:'动画风校园湖岸，棕榈、长椅与远处的教学楼'},
 bookshop:{name:'雨后书屋',note:'檐下的一点安静',caption:'雨后书屋 · 下一页，慢慢读',description:'动画风校园书屋，雨棚、书架、花盆与雨后的石板路'},
 terrace:{name:'蓝调晚庭',note:'等一盏灯亮起来',caption:'蓝调晚庭 · 给今天留一盏灯',description:'动画风校园露台，暮色、育苗架、暖窗与灯串'},
};
export function homeSkinDetails(id){return HOME_SKIN_DETAILS[id]||HOME_SKIN_DETAILS.pixel}
export function bindSkinPicker(root){
 const opened=()=>root.querySelector('.scene-caption .home-skin-picker[open]');
 root.addEventListener('click',e=>{
  const picker=opened();
  if(picker&&(!picker.contains(e.target)||e.target.closest('[data-skin]')))picker.open=false;
 });
 root.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  const picker=opened();
  if(picker){picker.open=false;picker.querySelector('summary').focus({preventScroll:true})}
 });
}
export function homeSkinPicker(selected){
 const current=homeSkinDetails(selected);
 return `<details class="home-skin-picker"><summary id="home-skin-summary" title="更换环境"><span class="skin-current"><span class="skin-swatch skin-swatch-${selected}" aria-hidden="true"></span><span><small>我的庭院</small><strong>${current.name}</strong></span></span><span class="skin-change"><span aria-hidden="true">⌄</span></span></summary><p class="skin-heading">选择校园风景</p><div class="skin-choices">${Object.entries(HOME_SKIN_DETAILS).map(([id,skin])=>`<button type="button" data-action="homeSkin" data-skin="${id}" aria-pressed="${selected===id}"><span class="skin-swatch skin-swatch-${id}" aria-hidden="true"></span><span><strong>${skin.name}</strong><small>${skin.note}</small></span></button>`).join('')}</div></details>`;
}
