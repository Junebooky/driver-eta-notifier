// Notification-only worker. Never cache authenticated pages or customer itineraries.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
const messages = {
  discussion: '새 댓글이나 답글, 멘션이 있습니다. 받은 댓글을 확인해 주세요.',
  departure: '픽업지로 출발할 시간입니다. 일정을 확인해 주세요.',
  test: '이 기기에서 운행 알림을 받을 수 있습니다.',
  complete: '운행이 종료됐습니다. 안전하게 주차한 후 일지를 작성해 주세요.',
  review: '본사에서 일지 보완을 요청했습니다. 내용을 확인해 주세요.',
  remind: '본사에서 일정 재확인을 요청했습니다.',
};
self.addEventListener('push',event=>{
  let data={};
  try{data=event.data.json() || {};}catch{}
  const kind=Object.hasOwn(messages,data.kind)?data.kind:'';
  const booking=/^[a-f0-9-]{36}$/i.test(data.booking)?data.booking:'';
  const date=/^\d{4}-\d{2}-\d{2}$/.test(data.date)?data.date:'';
  event.waitUntil(self.registration.showNotification(kind==='discussion'?'기사 토론':'기사 운행 알림',{
    body:messages[kind] || '앱에서 새 알림을 확인해 주세요.',
    icon:'/cockpit_app_icon.png',tag:[kind,booking,date].join('-'),data:{kind,booking,date},
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const {kind,booking,date}=event.notification.data || {};
  const target=new URL('/',self.location.origin);
  if(kind==='discussion')target.hash='discussion-inbox';
  if(kind==='remind')target.hash='schedule';
  if(kind==='departure')target.hash='pickup?'+new URLSearchParams({booking});
  if(kind==='review' || kind==='complete')target.hash='log?'+new URLSearchParams({booking,date});
  event.waitUntil(self.clients.openWindow(target.href));
});
