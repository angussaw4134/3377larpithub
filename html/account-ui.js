(() => {
  const page = document.getElementById('screen-personal');
  if (!page) return;
  function render() {
    const current = {...window.ProfileDetails.get(), ...DemoSettings.getContact()};
    const mapping = {name: 'name', email: 'email', mobile: 'phone', phone: 'otherPhone', residential: 'address', mailing: 'address'};
    const empty = {name: 'Add your name', email: 'Add your email', phone: 'Add your mobile number', otherPhone: 'Add landline or international number', address: 'Add your address'};
    for (const [id, field] of Object.entries(mapping)) {
      const value = current[field];
      document.getElementById('personal-' + id).textContent = typeof value === 'string' && value.trim() ? value.trim() : empty[field];
    }
  }
  const feedback = [...page.querySelectorAll('[data-personal-feedback]')];
  feedback.forEach(button => button.addEventListener('click', () => {
    feedback.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
  }));
  window.AccountDetails = {render};
  render();
})();
