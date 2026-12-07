const pages = { overview: 'Overview', calendar: 'Calendar', bookings: 'Bookings' };
function updateNavigation() {
  const requested = location.hash.slice(1);
  if (requested === 'main' && document.querySelector('[data-staff-tab][aria-current]')) return;
  const view = Object.hasOwn(pages, requested) ? requested :
    new URLSearchParams(location.search).has('project') ? 'bookings' : 'overview';
  document.body.dataset.view = view;
  document.getElementById('staff-title').textContent = pages[view];
  for (const link of document.querySelectorAll('[data-staff-tab]')) {
    if (link.dataset.staffTab === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', updateNavigation);
updateNavigation();
