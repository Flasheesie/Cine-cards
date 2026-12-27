// Comportements propres aux écrans tactiles et petits écrans
// La grande carte se retourne d'un appui
document.getElementById('card-modal-overlay').addEventListener('click', e => {
  const card = e.target.closest('.modal-card-container');
  if (card && !e.target.closest('button') && window.matchMedia('(hover: none)').matches) card.classList.toggle('flipped');
});

// La page derrière ne défile plus quand une fenêtre est ouverte
const overlayWatcher = new MutationObserver(() => {
  document.body.classList.toggle('overlay-open', !!document.querySelector('.overlay.show'));
});
document.querySelectorAll('.overlay').forEach(o => overlayWatcher.observe(o, { attributes: true, attributeFilter: ['class'] }));

// Retire l'ancien mode installable des appareils qui l'ont reçu
if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.unregister()).catch(() => {});
if (window.caches) caches.delete('cine-cards').catch(() => {});
