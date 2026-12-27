// Onglet Profil : avatar, chiffres, vitrine, amies et comparaison.
// Les collections sont seulement lues. Le profil est rangé à part, dans le champ « profile » de la fiche utilisateur.
(() => {
  const AVATARS = ['🎬', '🍿', '🎞️', '⭐', '🦄', '🐱', '🐼', '🦊', '👑', '🧙', '🦸', '👻', '🚀', '🌸', '🔥', '💜'];
  const MAX_VITRINE = 6;
  let users = [];                                  // fiches lues en ligne
  let profile = { avatar: '🎬', vitrine: [] };     // mon profil
  let online = false;                              // aucune écriture tant que le profil n'a pas été lu
  let friend = null;                               // { pseudo, movies, profile, missing }
  let request = 0;
  let target = null;                               // joueur demandé depuis le classement

  const root = () => document.getElementById('profil-content');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bg = url => `background-image: url('${esc(String(url || '').replace(/'/g, '%27'))}')`;
  const cleanProfile = p => ({
    avatar: p && AVATARS.includes(p.avatar) ? p.avatar : '🎬',
    vitrine: p && Array.isArray(p.vitrine) ? p.vitrine.slice(0, MAX_VITRINE) : []
  });
  const avatarHTML = (value, size) => `<span class="pf-avatar pf-${size}">${esc(value)}</span>`;
  const looseKey = m => `${normalize(m.title)}|${m.type}|${m.year || 'NA'}`;

  function statsHTML(movies) {
    let minutes = 0, episodes = 0;
    const rarity = { legendaire: 0, epique: 0, rare: 0, commune: 0 };
    movies.forEach(m => {
      if (rarity[m.rarity] !== undefined) rarity[m.rarity]++;
      if (m.type === 'Série') {
        const seen = Object.values(m.watchedEpisodes || {}).reduce((n, list) => n + list.length, 0);
        episodes += seen;
        if (m.episodeRuntime) minutes += m.episodeRuntime * seen;
        else minutes += m.runtime || 0;
      } else minutes += m.runtime || 0;
    });
    const tile = (value, label, color) => `<div class="pf-stat"><strong style="color:${color || 'var(--neon-blue)'}">${value}</strong><span>${label}</span></div>`;
    return `<div class="pf-stats">
      ${tile(movies.filter(m => m.type === 'Film').length, 'Films')}
      ${tile(movies.filter(m => m.type === 'Série').length, 'Séries', 'var(--neon-pink)')}
      ${tile(episodes, 'Épisodes vus', 'var(--neon-pink)')}
      ${tile(Math.round(minutes / 60) + ' h', 'De visionnage', 'var(--success)')}
      ${tile(rarity.legendaire, 'Légendaires', 'var(--gold)')}
      ${tile(rarity.epique, 'Épiques', 'var(--neon-pink)')}
      ${tile(rarity.rare, 'Rares')}
      ${tile(rarity.commune, 'Communes', '#aaa')}
    </div>`;
  }

  const cardHTML = (m, extra = '', attrs = '') =>
    `<div class="pf-item"><div class="pf-card ${esc(m.rarity)}" style="${bg(m.poster)}" title="${esc(m.title)}" ${attrs}></div><span>${esc(m.title)}</span>${extra}</div>`;

  function vitrineCards(movies, keys) {
    return keys.map(k => movies.find(m => getMovieUniqueKey(m) === k)).filter(Boolean);
  }

  function renderMine() {
    const shown = vitrineCards(myMovies, profile.vitrine);
    const others = users.filter(u => u.pseudo && u.pseudo !== appSettings.pseudo)
      .sort((a, b) => a.pseudo.localeCompare(b.pseudo));
    root().innerHTML = `
      <div class="glass-panel pf-head">
        ${avatarHTML(profile.avatar, 'big')}
        <div><h2>${esc(appSettings.pseudo)}</h2>
        ${online ? '<button class="btn-sync" data-act="avatars">Changer d\'avatar</button>' : '<p>Hors ligne : avatar, vitrine et amies indisponibles.</p>'}</div>
      </div>
      <div id="pf-picker" class="glass-panel" hidden></div>
      <div class="glass-panel"><h3>📊 Mes chiffres</h3>${statsHTML(myMovies)}</div>
      ${online ? `
      <div class="glass-panel"><h3>✨ Ma vitrine</h3>
        ${shown.length ? `<div class="pf-grid">${shown.map(m => cardHTML(m)).join('')}</div>` : '<p>Aucune carte exposée.</p>'}
        <button class="btn-sync" data-act="edit-vitrine">Choisir mes cartes</button>
      </div>
      <div class="glass-panel"><h3>👯 Mes amies</h3>
        ${others.length ? `<div class="pf-friends">${others.map(u => `<button class="pf-friend" data-act="friend" data-id="${users.indexOf(u)}">
          ${avatarHTML(cleanProfile(u.profile).avatar, 'small')}<span>${esc(u.pseudo)}</span><small>${Number(u.totalCards) || 0} cartes</small></button>`).join('')}</div>` : '<p>Personne d\'autre pour le moment.</p>'}
      </div>` : ''}`;
  }

  function renderFriend() {
    const mine = new Set();
    myMovies.forEach(m => { mine.add(getMovieUniqueKey(m)); mine.add(looseKey(m)); });
    const has = m => mine.has(getMovieUniqueKey(m)) || mine.has(looseKey(m));
    const missing = friend.movies.filter(m => !has(m));
    friend.missing = missing;
    const shown = vitrineCards(friend.movies, friend.profile.vitrine);
    const button = (m, i) => {
      if (!m.tmdbId) return '';
      const wished = myWishlist.some(w => w.tmdbId === m.tmdbId && w.type === m.type);
      return `<button class="pf-wish" data-act="wish" data-id="${i}" ${wished ? 'disabled' : ''}>${wished ? '✔ Souhaitée' : '🌟 Souhait'}</button>`;
    };
    root().innerHTML = `
      <button class="btn-sync" data-act="back">← Mon profil</button>
      <div class="glass-panel pf-head">${avatarHTML(friend.profile.avatar, 'big')}<div><h2>${esc(friend.pseudo)}</h2>
        <p>${friend.movies.length - missing.length} carte(s) en commun</p></div></div>
      <div class="glass-panel"><h3>📊 Ses chiffres</h3>${statsHTML(friend.movies)}</div>
      ${shown.length ? `<div class="glass-panel"><h3>✨ Sa vitrine</h3><div class="pf-grid">${shown.map(m => cardHTML(m)).join('')}</div></div>` : ''}
      <div class="glass-panel"><h3>🔎 Ses cartes que tu n'as pas (${missing.length})</h3>
        ${missing.length ? `<div class="pf-grid">${missing.map((m, i) => cardHTML(m, button(m, i))).join('')}</div>` : '<p>Tu as déjà toutes ses cartes.</p>'}
      </div>`;
  }

  function renderPicker(kind) {
    const box = document.getElementById('pf-picker');
    box.hidden = false;
    if (kind === 'avatar') {
      box.innerHTML = `<h3>Choisis ton avatar</h3>
        <div class="pf-avatars">${AVATARS.map(a => `<button data-act="set-avatar" data-value="${a}">${a}</button>`).join('')}</div>`;
    } else {
      box.innerHTML = `<h3>Ma vitrine (${MAX_VITRINE} cartes maximum)</h3>
        <button class="btn-submit" data-act="close">Terminé</button>
        <input type="search" id="pf-search" placeholder="🔍 Chercher une carte..." autocomplete="off">
        <p id="pf-none" hidden>Aucune carte trouvée.</p>
        <div class="pf-grid">${myMovies.map((m, i) => cardHTML(m, '', `data-act="toggle" data-id="${i}"`)).join('') || '<p>Ajoute d\'abord des cartes.</p>'}</div>`;
      markSelected();
    }
    box.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  // Masque les cartes hors recherche, sans toucher à la sélection
  function filterPicker(text) {
    const wanted = normalize(text);
    let found = 0;
    document.querySelectorAll('#pf-picker [data-act="toggle"]').forEach(el => {
      const match = !wanted || normalize(myMovies[el.dataset.id].title).includes(wanted);
      el.parentElement.hidden = !match;
      if (match) found++;
    });
    document.getElementById('pf-none').hidden = !wanted || found > 0;
  }

  function markSelected() {
    document.querySelectorAll('#pf-picker [data-act="toggle"]').forEach(el =>
      el.classList.toggle('pf-selected', profile.vitrine.includes(getMovieUniqueKey(myMovies[el.dataset.id]))));
  }

  async function saveProfile() {
    if (!online || !cloudReady || !appSettings.pseudo) return;
    try {
      await withTimeout(db.collection('users').doc(appSettings.pseudo).set({ profile }, { merge: true }));
    } catch (e) {
      console.error('Erreur profil :', e);
      showSyncWarning('❌ Profil non enregistré en ligne.');
    }
  }

  window.loadProfile = async function() {
    const current = ++request;
    friend = null;
    root().innerHTML = '<p class="pf-loading">Chargement du profil...</p>';
    try {
      if (!cloudReady) throw new Error('hors ligne');
      const snapshot = await withTimeout(db.collection('users').get());
      if (current !== request) return;
      users = [];
      snapshot.forEach(doc => users.push({ ...doc.data(), pseudo: doc.id }));
      profile = cleanProfile(users.find(u => u.pseudo === appSettings.pseudo)?.profile);
      online = true;
    } catch (e) {
      if (current !== request) return;
      users = []; profile = cleanProfile(); online = false;
    }
    renderMine();
    const wanted = users.find(u => u.pseudo === target && u.pseudo !== appSettings.pseudo);
    target = null;
    if (wanted) await openFriend(wanted);
  };

  window.openPlayerProfile = function(encodedPseudo) {
    target = decodeURIComponent(encodedPseudo);
    switchTab('profil');
    window.scrollTo(0, 0);
  };

  async function openFriend(user) {
    const current = ++request;
    root().innerHTML = '<p class="pf-loading">Chargement...</p>';
    try {
      const snap = await withTimeout(db.collection('saves').doc(user.pseudo).get());
      // Anciens comptes : la collection est encore dans la fiche utilisateur
      const str = (snap.exists ? snap.data().moviesStr : user.moviesStr) || '[]';
      const movies = JSON.parse(str);
      if (current !== request) return;
      friend = { pseudo: user.pseudo, movies, profile: cleanProfile(user.profile) };
      renderFriend();
      window.scrollTo(0, 0);
    } catch (e) {
      if (current !== request) return;
      renderMine();
      showSyncWarning('❌ Impossible de lire cette collection.');
    }
  }

  document.getElementById('profil-content').addEventListener('input', e => {
    if (e.target.id === 'pf-search') filterPicker(e.target.value);
  });

  document.getElementById('profil-content').addEventListener('click', async e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'avatars') renderPicker('avatar');
    else if (act === 'edit-vitrine') renderPicker('vitrine');
    else if (act === 'close') renderMine();
    else if (act === 'back') { friend = null; renderMine(); }
    else if (act === 'friend') openFriend(users[el.dataset.id]);
    else if (act === 'set-avatar') { profile.avatar = el.dataset.value; renderMine(); await saveProfile(); }
    else if (act === 'toggle') {
      const key = getMovieUniqueKey(myMovies[el.dataset.id]);
      // Les cartes supprimées depuis ne comptent plus dans la limite
      profile.vitrine = profile.vitrine.filter(k => myMovies.some(m => getMovieUniqueKey(m) === k));
      if (profile.vitrine.includes(key)) profile.vitrine = profile.vitrine.filter(k => k !== key);
      else if (profile.vitrine.length < MAX_VITRINE) profile.vitrine.push(key);
      else { alert(`Maximum ${MAX_VITRINE} cartes dans la vitrine.`); return; }
      markSelected();
      await saveProfile();
    } else if (act === 'wish') {
      const movie = friend.missing[el.dataset.id];
      const shownFriend = friend;
      el.disabled = true;
      // Même ajout que depuis la liste de souhaits
      await addWishItemFromTmdb(movie.tmdbId, movie.type === 'Série' ? 'tv' : 'movie');
      if (friend === shownFriend) {
        const wished = myWishlist.some(w => w.tmdbId === movie.tmdbId && w.type === movie.type);
        el.disabled = wished;
        el.textContent = wished ? '✔ Souhaitée' : '🌟 Souhait';
      }
    }
  });
})();
