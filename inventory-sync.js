(()=>{'use strict';
const $=id=>document.getElementById(id);
const config={
    apiKey: "AIzaSyAFd_IPlACJlpxeGsNE7Iq3dQm-VYu5Ba4",
    authDomain: "warehouse-map-b6ed6.firebaseapp.com",
    databaseURL: "https://warehouse-map-b6ed6-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "warehouse-map-b6ed6",
    storageBucket: "warehouse-map-b6ed6.firebasestorage.app",
    messagingSenderId: "196261680344",
    appId: "1:196261680344:web:fdd54671cf57690744f3ad",
    measurementId: "G-7GZFEYSDSJ"
};
const state=(kind,title,detail)=>{document.querySelector('.syncbar').dataset.state=kind;$('sync-status').textContent=title;$('sync-detail').textContent=detail;$('sync-status').title=detail;};
const buttons=(logged,retry=false)=>{$('login').hidden=logged;$('logout').hidden=!logged;$('retry-sync').hidden=!retry;};
const refresh=(data,ready)=>window.WarehouseInventory?.refresh(data,ready);
let auth,db,cellsRef,connectedRef,valueHandler,errorHandler,connectionHandler,epoch=0,connected=false,received=false,logged=false,blocked=false,lastSync=null;
function detach(){epoch++;if(cellsRef&&valueHandler)cellsRef.off('value',valueHandler);if(connectedRef&&connectionHandler)connectedRef.off('value',connectionHandler);cellsRef=connectedRef=valueHandler=errorHandler=connectionHandler=null;connected=false;received=false;blocked=false;lastSync=null;}
function showConnection(){if(!logged||blocked)return;if(!connected){state('offline',received?'Нет связи · последние данные':'Подключение к базе…',received?'Показаны последние данные'+(lastSync?' на '+lastSync.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'')+'. Изменения пока не поступают.':'Ожидаем соединение с Warehouse Map.');}else if(received){state('live','Warehouse Map · синхронизировано','Последнее обновление: '+lastSync.toLocaleTimeString('ru-RU')+'.');}else state('loading','Загрузка ячеек…','Получаем содержимое склада.');}
function listen(user){
 detach();refresh(null,false);logged=!!user;buttons(logged);
 if(!user){state('login','Войдите в Warehouse Map','Используйте аккаунт заказов.');return;}
 const current=epoch;
 state('loading','Подключение к Warehouse Map…','Получаем содержимое ячеек.');
 cellsRef=db.ref('warehouse/cells');connectedRef=db.ref('.info/connected');
 connectionHandler=snap=>{if(current!==epoch)return;connected=snap.val()===true;showConnection();};
 valueHandler=snap=>{if(current!==epoch||blocked)return;received=true;lastSync=new Date();refresh(snap.val(),true);showConnection();};
 errorHandler=e=>{if(current!==epoch)return;blocked=true;received=false;refresh(null,false);const denied=/permission.denied/i.test(e?.code||e?.message||'');state('error',denied?'Нет доступа к ячейкам':'Ошибка чтения остатков',denied?'Проверьте аккаунт и действующие права Warehouse Map.':'Повторите подключение к базе.');buttons(true,true);};
 connectedRef.on('value',connectionHandler);
 cellsRef.on('value',valueHandler,errorHandler);
}
startOrdersLogin(config,(orders,map)=>{
 auth=map.auth();
 db=map.database();
 $('retry-sync').onclick=()=>listen(auth.currentUser);
 listen(auth.currentUser);
 window.startDesignSync?.(map);
});
})();
