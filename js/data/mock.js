/* ============================================================
   Ритм — слой данных (заглушка)
   Страницы пока статичны. Здесь описаны сущности и моковые данные,
   чтобы подключать базу, не трогая вёрстку: заменить тела методов
   Ritm.api.* на fetch() к вашему бэкенду.
   ============================================================ */
(function (g) {
  var Ritm = g.Ritm = g.Ritm || {};

  /* Схема сущностей (для проектирования таблиц):
     user          { id, name, email, wake, sleep, tz, chronotype }
     task          { id, userId, title, startsAt, durationMin, kind: work|study|rest|personal, source: manual|habit|meeting, habitId?, meetingId?, done }
     habit         { id, userId, title, time, days[0-6], streak, shared: false|habitShareId }
     habitShare    { id, habitId, memberIds[], weeklyGoal?, windowId? }
     goal          { id, userId, title, progress, unit, target, habitShareId? }
     friendship    { id, userId, friendId, status: pending|accepted|blocked, visibility: busyFree|habits|goals }
     freeWindow    { userId, date, from, to }                      -- считается по task, ночью всегда занят (23:00–07:00)
     meeting       { id, organizerId, title, startsAt, durationMin, invitees[{userId, status: wait|yes|no}] }
     tip           { id, userId, kind, text, evidence, status: new|accepted|snoozed }
     notification  { id, userId, kind: invite|tip|support|summary, payload, read }
  */
  Ritm.mock = {
    user: { id: 1, name: 'Алекс', email: 'alex@example.com', wake: '07:20', sleep: '22:50' },
    tasks: [
      { id: 1, title: 'подъём и завтрак', startsAt: '07:20', durationMin: 70, source: 'habit' },
      { id: 2, title: 'дорога на работу', startsAt: '08:30', durationMin: 30, source: 'manual' },
      { id: 3, title: 'работа', startsAt: '09:00', durationMin: 240, source: 'manual' },
      { id: 4, title: 'обед и отдых', startsAt: '13:00', durationMin: 60, source: 'manual' },
      { id: 5, title: 'работа', startsAt: '14:00', durationMin: 240, source: 'manual' },
      { id: 7, title: 'отбой', startsAt: '22:50', durationMin: 0, source: 'habit' }
    ],
    friends: [{ id: 2, name: 'Катя' }, { id: 3, name: 'Мария' }, { id: 4, name: 'Дима' }]
  };

  /* Единая точка входа для будущего бэкенда */
  Ritm.api = {
    base: '/api',
    tasks: function (date) { return Promise.resolve(Ritm.mock.tasks); },
    saveTask: function (task) { return Promise.resolve(task); },
    friends: function () { return Promise.resolve(Ritm.mock.friends); },
    freeWindows: function (userIds, date) { return Promise.resolve([]); }
  };
})(window);
