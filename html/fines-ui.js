(() => {
  const page = document.getElementById('screen-fines');
  if (!page) return;
  const tabs = [...page.querySelectorAll('[role="tab"]')];
  const header = document.getElementById('fd-header-shot');
  const panel = document.getElementById('fd-shot-panel');
  const scroll = page.querySelector('.fd-scroll');
  const terms = document.getElementById('fd-terms');
  const termsScroll = terms.querySelector('.fd-terms-scroll');
  const finesLayout = document.getElementById('fd-fines-layout');
  const demeritsLayout = document.getElementById('fd-demerits-layout');
  const views = {
    fines: { width: 1179, height: 2416, image: 'fines.png' },
    demerits: { width: 1014, height: 2059, headerHeight: 270, tabTop: '43%', image: 'demerits-2026-08-24.png' },
    terms: { width: 1179, height: 2414, image: 'terms-end.png' }
  };
  function selectTab(selected, accepted = false) {
    const name = selected.dataset.view;
    const askingTerms = name === 'demerits' && !accepted;
    const viewName = askingTerms ? 'terms' : name;
    const view = views[viewName];
    page.dataset.view = viewName;
    page.style.setProperty('--fd-header-width', view.width);
    page.style.setProperty('--fd-header-height', view.headerHeight || 333);
    page.style.setProperty('--fd-tab-top', view.tabTop || '45.95%');
    header.src = 'fines-screenshots/' + view.image;
    header.width = view.width;
    header.height = view.height;
    tabs.forEach(tab => {
      const active = tab === selected;
      tab.setAttribute('aria-selected', String(active));
      tab.setAttribute('aria-controls', tab.dataset.view === 'demerits' && askingTerms ? 'fd-terms' : 'fd-shot-panel');
      tab.tabIndex = active ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', selected.id);
    scroll.hidden = askingTerms;
    terms.hidden = !askingTerms;
    finesLayout.hidden = name !== 'fines';
    demeritsLayout.hidden = name !== 'demerits';
    scroll.scrollTop = 0;
    termsScroll.scrollTop = 0;
    if (askingTerms) termsScroll.focus({ preventScroll: true });
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      let next;
      if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
      else if (event.key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length];
      else if (event.key === 'Home') next = tabs[0];
      else if (event.key === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      event.preventDefault();
      selectTab(next);
      next.focus({ preventScroll: true });
    });
  });
  document.getElementById('fd-terms-accept').addEventListener('click', () => {
    selectTab(tabs[1], true);
    tabs[1].focus({ preventScroll: true });
  });
  window.FinesDemo = { reset() { selectTab(tabs[0]); } };
})();
