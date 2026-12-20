(function () {
  const key = 'cuac-access';
  const fragment = new URLSearchParams(location.hash.slice(1));
  const invite = fragment.get('access');
  if (invite) {
    sessionStorage.setItem(key, invite);
    history.replaceState(null, '', location.pathname + location.search + (fragment.get('page') ? '#' + fragment.get('page') : ''));
  }
  window.clubRequest = async function (endpoint, body, view, ids) {
    const password = sessionStorage.getItem(key);
    if (!password) throw Error('동아리 공유 링크로 접속하거나 접근 암호를 입력하세요.');
    const response = await fetch(endpoint, {method:'POST', body:JSON.stringify({...body,auth:password, ...(body ? {} : {action:'read',view,ids})}), signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('공유 저장소에 연결하지 못했습니다.');
    const data = await response.json();
    if (data.error) {
      if (data.error === "접근 권한이 없습니다.") { sessionStorage.removeItem(key); showAccessButton(); }
      throw Error(data.error);
    }
    return data;
  };
  function showAccessButton() {
    if (sessionStorage.getItem(key) || document.getElementById('club-access-button')) return;
    const button = document.createElement('button');
    button.id = 'club-access-button';
    button.textContent = '동아리 기록 접근';
    button.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:1000;padding:10px 16px;background:white;color:#14251b;border:1px solid #14251b;font:inherit;cursor:pointer';
    button.onclick = () => {
      const value = prompt('동아리 공용 비밀번호');
      if (value) { sessionStorage.setItem(key, value.trim()); location.reload(); }
    };
    document.body.append(button);
  }
  window.addEventListener('DOMContentLoaded', showAccessButton);
})();
