/* AccessHub support navigation; no official agency support or verification. */
(() => {
  'use strict';
  const topics = ['Logging in', 'Installation', 'App navigation', 'Image loading', 'Add-ons', 'Billing', 'Other'];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let panel, motion;
  function stop() { motion?.cancel(); motion = null; }
  function route(kind = 'menu', back = false) {
    stop();
    const menu = kind === 'menu';
    const title = menu ? 'Help and support' : kind === 'feedback' ? 'Give feedback' : 'Report an issue';
    panel.innerHTML = `<header class="ah-help-header"><button type="button" id="ah-help-back" aria-label="${menu ? 'Close help and support' : 'Back to help menu'}">‹</button><h1 id="ah-help-title" tabindex="-1">${title}</h1></header><div class="ah-help-content"><p class="ah-help-brand">ACCESSHUB SUPPORT</p><h2>${menu ? 'How can we help?' : kind === 'feedback' ? 'What would you like to share feedback about?' : 'What are you having trouble with?'}</h2><p class="ah-help-description">${menu ? 'Share an idea, report a problem, or pick up a conversation.' : 'Choose a topic. You can review your message in AccessHub Support before sending it.'}</p><div class="ah-help-options">${menu ? '<button type="button" data-help-kind="feedback"><span><strong>Give feedback</strong><small>Tell us what could be better</small></span><span aria-hidden="true">→</span></button><button type="button" data-help-kind="issue"><span><strong>Report an issue</strong><small>Get help with the app</small></span><span aria-hidden="true">→</span></button><a href="https://accesshub-support-app.fejiofasj.workers.dev/" data-help-link><span><strong>Your conversations</strong><small>View tickets and replies</small></span><span aria-hidden="true">↗</span></a>' : (kind === 'feedback' ? ['General feedback', ...topics] : topics).map(topic => `<a data-help-link href="https://accesshub-support-app.fejiofasj.workers.dev/?help=${kind}&topic=${encodeURIComponent(topic)}"><strong>${topic}</strong><span aria-hidden="true">→</span></a>`).join('')}</div><p class="ah-help-note">Support is provided by AccessHub. This demo is not an official government service.</p><p id="ah-help-status" role="status"></p></div>`;
    panel.querySelector('#ah-help-back').onclick = () => menu ? panel.close() : route('menu', true);
    panel.querySelectorAll('[data-help-kind]').forEach(button => button.onclick = () => route(button.dataset.helpKind));
    panel.querySelectorAll('[data-help-link]').forEach(link => link.onclick = event => {
      const bridge = window.webkit?.messageHandlers?.openurl;
      if (!bridge) return; // Normal same-tab HTTPS navigation also works without popup permission.
      event.preventDefault();
      try { bridge.postMessage(link.href); }
      catch { location.assign(link.href); }
    });
    if (!reduced.matches && typeof panel.animate === 'function') {
      motion = panel.querySelector('.ah-help-content').animate([
        {opacity:.2, transform:`translateX(${back ? '-24px' : '32px'})`},
        {opacity:1, transform:'translateX(0)'}
      ], {duration:300, easing:'cubic-bezier(.22,1,.36,1)'});
    }
    panel.querySelector('#ah-help-title').focus({preventScroll:true});
  }
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-action="accesshubHelp"]')) return;
    event.preventDefault();event.stopImmediatePropagation();
    if (!panel) {
      panel=document.createElement('dialog');panel.id='accesshub-help';
      panel.setAttribute('aria-labelledby','ah-help-title');panel.addEventListener('close',stop);
      document.body.append(panel);
    }
    if (!panel.open) panel.showModal();
    route();
  }, true);
  reduced.addEventListener('change', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
})();
