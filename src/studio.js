(function () {
  'use strict';
  const raw = location.hash.slice(1);
  if (!raw || raw.startsWith('read=')) {
    location.replace('/' + location.hash);
    return;
  }
  if (raw === 'notebook' || raw.startsWith('notebook&')) {
    location.replace('/#objects');
    return;
  }
  const params = new URLSearchParams(raw);
  if (params.has('record')) {
    params.set('tab', 'inquiry');
    location.replace('/#' + params.toString());
  } else {
    location.replace('/#inquiry');
  }
})();
