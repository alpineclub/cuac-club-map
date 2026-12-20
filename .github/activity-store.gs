function readClub_(event) {
  const store = PropertiesService.getScriptProperties();
  if (event?.parameter?.view === 'map-feedback') {
    try { return mapFeedbackRead(store,event.parameter.ids); }
    catch (error) { return reply({error:error.message}); }
  }
  if (event?.parameter?.view === 'gallery') return galleryRead(store);
  if (event?.parameter?.view === 'club') return reply(clubRecords(store));
  const rows = Object.entries(store.getProperties())
    .filter(([key]) => key.startsWith('activity:') && key.split(':').length === 2)
    .map(([, value]) => JSON.parse(value))
    .filter(row => !row.deleted);
  return reply({rows});
}

function doPost(event) {
  const lock = LockService.getScriptLock();
  try {
    const request = JSON.parse(event.postData.contents);
    if (!clubAuthorized_(request.auth)) return reply({error:"접근 권한이 없습니다."});
    if (request.action === "read") return readClub_({parameter:{view:request.view,ids:request.ids}});
    if (request.section === 'map-feedback') return mapFeedbackWrite(request);
    if (request.section === 'gallery') return galleryWrite(request);
    if (request.section) return clubWrite(request);
    const creating = request.action === 'create';
    const id = creating ? Utilities.getUuid() : request.id;
    if (!/^[a-f0-9-]{36}$/.test(id) || !['create', 'update', 'delete'].includes(request.action)) throw Error('잘못된 요청입니다.');
    lock.waitLock(5000);
    const store = PropertiesService.getScriptProperties();
    const key = 'activity:' + id;
    const previous = JSON.parse(store.getProperty(key) || 'null');
    if (!creating && (!previous || previous.version !== request.version)) throw Error('기록이 바뀌었습니다. 새로고침 후 다시 시도하세요.');
    if (request.action === 'delete') {
      if (!previous.deleted) store.setProperty(key, JSON.stringify({...previous, deleted: true, version: previous.version + 1}));
      return reply({ok: true});
    }
    if (previous?.deleted) throw Error('삭제된 기록입니다.');
    const row = { id, version: (previous?.version || 0) + 1 };
    for (const [field, limit] of [['title', 90], ['date', 10], ['type', 12], ['place', 110], ['note', 600], ['photo', 450]]) {
      const value = request[field];
      if (typeof value !== 'string' || value.length > limit) throw Error('입력값을 확인하세요.');
      row[field] = value.trim();
    }
    if (!row.title || !row.place || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !['산행','클라이밍','암벽등반','행사·대회','기타'].includes(row.type) ||
        (row.photo && !/^https:\/\/[^\s]+$/.test(row.photo))) throw Error('필수 항목 또는 사진 주소를 확인하세요.');
    if (creating && Object.keys(store.getProperties()).filter(key => key.startsWith('activity:')).length >= 120) throw Error('저장 한도에 도달했습니다.');
    store.setProperty(key, JSON.stringify(row));
    return reply({ok: true});
  } catch (error) {
    return reply({error: error.message});
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return reply({error:"접근 권한이 없습니다."}); }
function clubAuthorized_(value) {
  if (typeof value !== "string" || value.length > 128) return false;
  const expected = PropertiesService.getScriptProperties().getProperty("CLUB_ACCESS_HASH");
  const actual = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value));
  return !!expected && actual === expected;
}
