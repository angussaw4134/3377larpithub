(() => {
  const hostname=location.hostname;
  const name=hostname ? hostname.split('.')[0] : 'Local preview';
  document.getElementById('login-server-name').textContent='Server: '+name;
})();
