import {app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, screen, session, shell, Tray} from 'electron';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {startSidecar,startupErrorText} from './sidecar.mjs';
import {launchUrl,startupFailure,workspaceLoader} from './listen-url.mjs';
import {isTrustedSender} from './window-policy.mjs';
import {readPetSettings,writePetSettings} from './pet-settings.mjs';
import {APP_USER_MODEL_ID,readDesktopSettings,createLoginItemControl,isQuietStartup,openedAtLogin as openedAtLoginFn,createLoginReopenGuard} from './desktop-settings.mjs';
import {appPaths,sidecarCommand} from './app-paths.mjs';
import {SMOKE_WAIT_SCALE,smokeMode,createSmokeRecorder,createQuitTrace} from './smoke-report.mjs';
import {createQuitCoordinator} from './quit-coordinator.mjs';
import {createMainWindow} from './main-window.mjs';
import {createEngineMonitor} from './engine-monitor.mjs';
import {createDesktopPreferences} from './desktop-preferences.mjs';
import {createFocusReminders} from './focus-reminders.mjs';
import {createPetController} from './pet-controller.mjs';
import {createTrayMenu} from './tray-menu.mjs';
import {createOfficialWindows} from './official-windows.mjs';
import {registerIpcRoutes} from './ipc-routes.mjs';
import {buildAppMenuTemplate,createPageMenuRegistry} from './app-menu.mjs';

// 这里只负责组装：各模块的状态都在自己的工厂里，electron 的对象从这里注入，检查脚本用假对象测试各模块。
const here=path.dirname(fileURLToPath(import.meta.url));
const paths=appPaths({isPackaged:app.isPackaged,resourcesPath:process.resourcesPath,here,platform:process.platform});
// 菜单与主界面共用同一份庭院规则，包含离线成长；打包时直接复制源模块。
const gardenEngine=import(pathToFileURL(paths.gardenEngine).href);
// Installation smoke runs use their own profile and Go state, never the user's account.
// app 的 ready 只能在它发生之前挂监听，smoke-report.mjs 又不能 import electron，所以由这里交给它记启动时刻。
const smoke=createSmokeRecorder({...smokeMode(process.env),onReady:callback=>app.once('ready',callback)});
if(smoke.enabled) app.setPath('userData',smoke.profile);
const userData=()=>app.getPath('userData');
// 平台相关的行为一律由这里显式传 process.platform，各模块缺省时与 Windows 的行为一致。
const mac=process.platform==='darwin';
// 只在 macOS 冒烟里：主窗口被别的窗口整个挡住时，Chromium 会把页面当作隐藏，<dialog> 的 close 事件和 requestAnimationFrame
// 都停下（已实测），界面冒烟的备份恢复、截图等步骤就会超时。冒烟核对的是功能不是遮挡节流，所以关掉按遮挡隐藏；正常使用与 Windows 不受影响。
if(smoke.enabled&&mac)app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
// 用户主动要看主窗口或引擎报错时把整个应用带到前台：macOS 上菜单栏图标和程序坞菜单不会激活应用。宠物菜单不接它，点宠物不抢前台焦点。
const activateApp=mac?()=>app.focus({steal:true}):()=>{};

let handle=null,startup=null,official=null,openedAtLogin=false;
// 登录项拉起后系统恢复重开造成的第一次二次启动或 activate 不弹主窗；whenReady 之后才读得到是不是登录时启动的。
let loginReopen=()=>false;
const quit=createQuitCoordinator({app,dialog,getMainWindow:()=>mainWindow.get(),showMainWindow:()=>mainWindow.show(),
  waitForStartup:()=>startup,closeWindows,stopEngine,trace:createQuitTrace(process.env)});
const mainWindow=createMainWindow({BrowserWindow,preload:paths.mainPreload,smoke,isQuitting:quit.isQuitting,quit:()=>app.quit(),
  openExternal:url=>official.openExternal(url),onWorkspaceSaved:()=>focus.workspaceSaved(),
  onCommandTimeout:()=>pet.say('这次操作未能确认，请打开应用核对后再试'),
  onRendererGone:()=>void engine.failed('窗口进程意外结束，请重新打开应用'),
  canHideToTray:()=>tray.exists(),onSessionEnd:()=>quit.sessionEnd(),platform:process.platform,activateApp});
const engine=createEngineMonitor({app,dialog,getMainWindow:()=>mainWindow.get(),isQuitting:quit.isQuitting,activateApp,
  healthWaitScale:smoke.enabled?SMOKE_WAIT_SCALE:1,recordError:smoke.record});
const preferences=createDesktopPreferences({Notification,dialog,getUserData:userData,
  applyEffects:current=>{pet.applyPreferences(current);focus.settingsChanged();},
  refreshTray:()=>tray.refresh(),publish:result=>mainWindow.send('szu:desktop-settings',result)});
const loadWorkspace=workspaceLoader(()=>handle);
// macOS 上通知没授权或发不出去时，换成宠物气泡加程序坞弹跳；Windows 不接，toast 失败时与原来一样什么也不多做。
const focus=createFocusReminders({Notification,loadWorkspace,readSettings:preferences.current,saveSettings:preferences.save,
  isSupported:()=>!smoke.enabled&&Notification.isSupported(),icon:paths.notificationIcon,onClick:()=>mainWindow.command('study'),
  onFailed:process.platform==='darwin'?()=>{pet.say('这一段专注完成了，回到学习书屋领取奖励吧');app.dock?.bounce('informational');}:undefined});
const pet=createPetController({BrowserWindow,Menu,screen,dialog,platform:process.platform,html:paths.petHtml,preload:paths.petPreload,
  smoke,petShot:process.env.SZU_PET_SHOT,gardenEngine,loadWorkspace,readPreferences:preferences.current,changeSettings:preferences.change,
  saveSettings:(scale,position)=>writePetSettings(userData(),scale,position),isQuitting:quit.isQuitting,
  observeWorkspace:snapshot=>focus.observe(snapshot),dispatch:command=>mainWindow.command(command),
  refreshTray:()=>tray.refresh(),publishScale:scale=>mainWindow.send('szu:pet-scale',scale),quit:()=>app.quit()});
const tray=createTrayMenu({Tray,Menu,icon:paths.trayIcon,readPreferences:preferences.current,petVisible:pet.isVisible,petSizeMenu:pet.sizeMenu,
  changeSettings:preferences.change,showMainWindow:()=>mainWindow.show(),quit:()=>app.quit(),recordError:smoke.record,debug:Boolean(process.env.SZU_PET_SHOT),
  platform:process.platform,setDockMenu:m=>app.dock?.setMenu(m)});
// macOS 的应用菜单：「页面」一栏跟着当前聚焦的学校或飞书窗口走，聚焦变化或窗口关掉时重建。Windows 不建应用菜单。
let focusedWindow=null;
const pages=mac?createPageMenuRegistry({onChange:()=>refreshAppMenu()}):null;
function refreshAppMenu(){
  Menu.setApplicationMenu(Menu.buildFromTemplate(buildAppMenuTemplate({version:appVersion(),isPackaged:app.isPackaged,
    pageMenu:pages.current(focusedWindow),onOpenMain:()=>mainWindow.show()})));
}
// 关于面板和菜单里显示的版本，与启动时核对引擎用的是同一份（安装版 package.json 的 szuVersion，开发时仓库的 VERSION）；读一次就记住。
let shownVersion=null;
function appVersion(){
  if(shownVersion===null){try{shownVersion=sidecarCommand(paths).expectedVersion;}catch{shownVersion=app.getVersion();}}
  return shownVersion;
}

async function startPet(){
  try{
    await pet.create();
    tray.create();
  }catch(e){
    // 宠物窗是增强功能，失败绝不能拖垮主界面。
    smoke.record('pet: '+e.message);
  }
}
// 退出第一步：停掉定时器与提醒，关掉所有窗口；渲染进程的事件流不能拖住后台引擎的优雅退出。
async function closeWindows(){
  engine.stop();
  focus.stop();
  pet.destroy();
  await official?.shutdown();
  tray.destroy();
  mainWindow.destroy();
}
// 退出第二步：停后台引擎（复用的便携版引擎属于别的启动器，handle.stop 不会停掉它）。
async function stopEngine(){
  try{if(handle)await handle.stop();}
  catch{if(!smoke.enabled)dialog.showErrorBox('后台服务未正常退出','请稍后重试；不要重复运行安装程序。');}
}
async function boot(){
  if(process.platform==='win32')app.setAppUserModelId(APP_USER_MODEL_ID);
  const savedPreferences=readDesktopSettings(userData());
  const loginItems=createLoginItemControl(app,{name:APP_USER_MODEL_ID});
  preferences.load(savedPreferences,loginItems);
  // 与启动引擎并行：升级换了安装目录时，把已登记的开机自启改指向当前程序。冒烟测试不碰真实注册表。
  const loginRepair=smoke.enabled?null:loginItems.repair().catch(()=>false);
  handle=await startSidecar(sidecarCommand(paths,{smoke:smoke.enabled,autoConnectCampus:preferences.current().autoConnectCampus,stderr:process.stderr}));
  await loginRepair;
  if(quit.isQuitting())return;
  official=createOfficialWindows({BrowserWindow,Menu,dialog,session,shell,getBaseURL:()=>handle.baseUrl,getToken:()=>handle.token,
    isQuitting:quit.isQuitting,reportSchoolCleanup:()=>!handle.owned&&!smoke.enabled,platform:process.platform,onWindowMenu:pages?.set});
  const mainWin=mainWindow.create(handle.baseUrl);
  engine.watch(handle);
  // 首次加载带一次性的 launch 凭据：Go 换成 HttpOnly Cookie 后 303 回到 /，页面此后的请求都自动带 Cookie。
  // loadURL 失败时的报错含完整地址，统一在启动失败的出口抹掉凭据。
  await mainWin.loadURL(launchUrl(handle));
  // macOS 的登录项不带 --autostart 参数，由系统在登录时拉起就同样不弹主窗（openedAtLogin 只在 darwin 上可能为 true）。
  if(!openedAtLogin){if(!isQuietStartup(process.argv))mainWin.show();}
  pet.restore(readPetSettings(userData()));
  if(!quit.isQuitting())await startPet();
  // Quiet login still needs an accessible way back if the system tray failed.
  if(!quit.isQuitting()&&!tray.get())mainWin.show();
  if(!quit.isQuitting())focus.start();
  await smoke.writeReport({app,mainWin:mainWindow.get(),handle,petRuntime:()=>({petWin:pet.window(),tray:tray.get(),getMenu:tray.menu,screen,
    getPetMenu:pet.menu,getPetMouse:pet.mouse,getPetHitLog:pet.hitLog,initialScale:pet.scale(),userData:userData()}),
    macRuntime:()=>({app,Menu,nativeImage,mainWin:mainWindow.get(),showMain:()=>mainWindow.show(),petWin:pet.window(),trayIcon:paths.trayIcon,
      loginItems,baseUrl:handle.baseUrl})});
}

const gotLock=app.requestSingleInstanceLock();
if(!gotLock)app.quit();
else{
  registerIpcRoutes({ipcMain,app,quit,pet,preferences,getOfficial:()=>official,onPetResult:mainWindow.commandFinished,
    isTrusted:event=>isTrustedSender(event,mainWindow.get(),handle?.baseUrl)});
  app.on('second-instance',(_event,argv)=>{if(!isQuietStartup(argv)&&!loginReopen())mainWindow.show();});
  // macOS 上点程序坞图标（或再次打开应用）走 activate：主窗口只是藏起来了，重新显示它。退出流程中不再弹出。
  if(mac)app.on('activate',()=>{if(!quit.isQuitting()&&!loginReopen())mainWindow.show();});
  app.whenReady().then(()=>{
    // 系统在应用启动完成时才告诉我们是不是登录项拉起的，所以放在 whenReady 里读；Windows 上恒为 false。
    openedAtLogin=openedAtLoginFn(app,process.platform);
    loginReopen=createLoginReopenGuard({platform:process.platform,openedAtLogin});
    if(mac){
      app.setAboutPanelOptions({applicationName:'szuDesktop',applicationVersion:appVersion(),copyright:''});
      refreshAppMenu();
      app.on('browser-window-focus',(_event,win)=>{focusedWindow=win;refreshAppMenu();});
      app.on('browser-window-blur',()=>{focusedWindow=null;refreshAppMenu();});
    }
    pet.watchDisplays();
    startup=boot();
    return startup;
  }).catch(async e=>{
    // 报错（例如 loadURL 的失败信息、页面地址）可能带着凭据：写进冒烟报告或错误框之前一律抹掉。
    const token=handle?.token;
    const failure=startupFailure(e,token);
    if(smoke.enabled)await smoke.writeFailure(failure,mainWindow.get(),token);
    // 后台引擎报告了具体原因（目录不可写等）或启动超时（旧进程仍在退出）时，重装解决不了，不再建议重装。
    else if(!quit.isQuitting())dialog.showErrorBox('szuDesktop 启动失败',startupErrorText(failure,{platform:process.platform}));
    app.quit();
  });
  app.on('window-all-closed',()=>app.quit());
  app.on('before-quit',event=>quit.beforeQuit(event));
}
