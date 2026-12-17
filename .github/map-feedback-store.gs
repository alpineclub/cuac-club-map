function mapFeedbackRead(store, ids) {
  if (typeof ids !== 'string' || ids.length > 1400) throw Error('장소를 확인하세요.');
  const keys = ids.split(',').filter(Boolean);
  if (!keys.every(mapFeedbackPlaceId)) throw Error('장소를 확인하세요.');
  const feedback = Object.fromEntries(keys.map(id => [id,{sum:0,votes:0,notes:[]}]));
  for (const [key,value] of Object.entries(store.getProperties())) {
    const [prefix,id] = key.split(':');
    if (prefix !== 'map-feedback' || !Object.hasOwn(feedback,id)) continue;
    const {rating,note,at} = JSON.parse(value);
    const place = feedback[id];
    if (rating) { place.sum += rating; place.votes++; }
    if (note) place.notes.push({text:note,at});
  }
  for (const place of Object.values(feedback)) place.notes.sort((a,b) => a.at.localeCompare(b.at));
  return reply({feedback});
}

function mapFeedbackPlaceId(id) {
  return typeof id === 'string' && /^[a-z0-9가-힣-]{1,70}$/i.test(id) && !Object.hasOwn(Object.prototype,id);
}

function mapFeedbackWrite(q) {
  const lock = LockService.getScriptLock();
  try {
    if (!mapFeedbackPlaceId(q.place) || typeof q.submission !== 'string' || !/^[a-f0-9-]{36}$/.test(q.submission) ||
        !Number.isInteger(q.rating) || q.rating < 0 || q.rating > 5 ||
        typeof q.note !== 'string' || q.note.length > 1000 || (!q.rating && !q.note.trim())) throw Error('점수나 메모를 확인하세요.');
    lock.waitLock(5000);
    const store = PropertiesService.getScriptProperties();
    const key = 'map-feedback:' + q.place + ':' + q.submission;
    if (!store.getProperty(key)) {
      const value = JSON.stringify({rating:q.rating,note:q.note.trim(),at:new Date().toISOString()});
      store.setProperty(key,value);
    }
    return mapFeedbackRead(store,q.place);
  } catch (error) { return reply({error:error.message}); }
  finally { if (lock.hasLock()) lock.releaseLock(); }
}
