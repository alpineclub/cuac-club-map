window.clubRequest = async function (endpoint, body, view, ids) {
  const response = await fetch(endpoint, {
    method: 'POST',
    body: JSON.stringify(body || {action: 'read', view, ids}),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error('공유 저장소에 연결하지 못했습니다.');
  const data = await response.json();
  if (data.error) throw Error(data.error);
  return data;
};
