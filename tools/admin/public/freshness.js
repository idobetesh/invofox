// A local clock for successful reads. Sorting and filtering never reset the age.
(() => {
  const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

  function render(time) {
    const date = new Date(time.dateTime);
    const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
    const age =
      minutes < 1
        ? 'just now'
        : minutes < 60
          ? relative.format(-minutes, 'minute')
          : minutes < 1440
            ? relative.format(-Math.floor(minutes / 60), 'hour')
            : relative.format(-Math.floor(minutes / 1440), 'day');
    time.textContent = time.dataset.label + ' ' + age;
    time.title = date.toLocaleString();
  }

  window.markUpdated = (id, at = Date.now(), label = 'Last updated') => {
    const target = document.getElementById(id);
    let time = document.getElementById(id + '-updated');
    if (!target || at === null || !Number.isFinite(new Date(at).getTime())) {
      time?.remove();
      return;
    }
    if (!time) {
      time = document.createElement('time');
      time.id = id + '-updated';
      time.className = 'data-freshness';
      target.before(time);
    }
    time.dateTime = new Date(at).toISOString();
    time.dataset.label = label;
    render(time);
  };

  function tick() {
    if (!document.hidden) document.querySelectorAll('time.data-freshness').forEach(render);
  }
  setInterval(tick, 15000);
  document.addEventListener('visibilitychange', tick);
})();
