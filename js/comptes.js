  function matchesUniverse(text, keys) {
    const hay = ` ${normalizeWords(text)} `;
    return keys.some(kw => { const k = normalizeWords(kw); return hay.includes(` ${k} `) || hay.includes(` ${k}s `); });
  }

  // VARIABLES GLOBALES
  let appSettings = JSON.parse(localStorage.getItem('thomasSettings_v74')) || {
    skipAnimation: false, precisionMode: false, dateMode: 'manual', searchMode: 'multi', universeCounts: {},
    highScores: { mystery: 0, chrono: 0, critic: 0 }, pseudo: "", pin: "",
    unlockedSkins: ['default'], activeSkin: 'default', adminBypassSkins: []
  };
  let myMovies = [];
  let myTop3 = { Film: [null, null, null], Série: [null, null, null] };
  let myWishlist = [];
  let notesVisible = true; let recentlyAddedKey = null; let currentPodiumSelectionType = null; let currentPodiumSelectionRank = null;
  let saveCloudTimeout = null;
  let wishlistRenderTimeout = null;
  let rouletteHighlightedId = null;

  // Timers de debounce dédiés pour une saisie ultra-fluide
  let galleryDebounceTimers = { Film: null, Série: null };
  let adminSearchTimer = null;
  let collectionsSearchTimer = null;
  let wishlistFilterTimer = null;

  // --- FONCTIONS UTILITAIRES D'IDENTIFICATION UNIQUE (ANTI-DOUBLONS HOMONYMES) ---
  const normalize = str => {
    if (!str) return '';
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, '');
  };

  function getMovieUniqueKey(m) {
    if (m.tmdbId) return `tmdb_${m.type}_${m.tmdbId}`;
    return `${normalize(m.title)}|${m.type}|${m.year || 'NA'}`;
  }

  function getPodiumToken(m) {
    return `${m.title}|||${m.year || 'N/A'}`;
  }

  function findMovieByPodiumToken(type, token) {
    if (!token) return null;
    if (token.includes('|||')) {
      const [tTitle, tYear] = token.split('|||');
      return myMovies.find(m => m.type === type && (m.title === tTitle || normalize(m.title) === normalize(tTitle)) && String(m.year || 'N/A') === String(tYear))
          || myMovies.find(m => m.type === type && (m.title === tTitle || normalize(m.title) === normalize(tTitle)));
    }
    return myMovies.find(m => m.type === type && (m.title === token || normalize(m.title) === normalize(token)));
  }

  function isMovieMatchingPodiumToken(movie, token) {
    if (!token || !movie) return false;
    if (token.includes('|||')) {
      const [tTitle, tYear] = token.split('|||');
      return (movie.title === tTitle || normalize(movie.title) === normalize(tTitle)) && String(movie.year || 'N/A') === String(tYear);
    }
    return movie.title === token || normalize(movie.title) === normalize(token);
  }

  // --- PROTECTION DES DONNÉES (v8.14) ---
  let cloudReady = false;   // aucune écriture Cloud tant que la sauvegarde en ligne n'a pas été lue
  let changeCounter = 0;

  function safeStore(key, value) {
    try { localStorage.setItem(key, value); return true; }
    catch (e) { showSyncWarning("⚠️ Stockage de l'appareil plein : pense à exporter un backup."); return false; }
  }

  function showSyncWarning(message) {
    let box = document.getElementById('sync-warning');
    if (!box) {
      box = document.createElement('div');
      box.id = 'sync-warning';
      box.style.cssText = 'position:fixed; left:50%; bottom:16px; transform:translateX(-50%); z-index:100000; width:max-content; max-width:92vw; padding:12px 18px; border-radius:12px; background:#2a0a12; border:1px solid #ff003c; color:#fff; font-size:13px; cursor:pointer;';
      box.onclick = () => box.remove();
      document.body.appendChild(box);
    }
    box.textContent = message + ' (cliquer pour fermer)';
  }

  function hideSyncWarning() { document.getElementById('sync-warning')?.remove(); }

  function withTimeout(promise, ms = 10000) {
    return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
  }

  function hasLocalData() {
    return myMovies.length > 0 || myWishlist.length > 0 || Object.values(myTop3 || {}).some(list => (list || []).some(Boolean));
  }

  // Copie de secours avant tout remplacement de données sur l'appareil
  function keepRescueCopy(owner, movies, top3, wishlist) {
    safeStore('cinecards_secours_' + (owner || 'inconnu'), JSON.stringify({ date: new Date().toISOString(), movies, top3, wishlist }));
  }

  function resetAccountData() {
    myMovies = [];
    myTop3 = { Film: [null, null, null], Série: [null, null, null] };
    myWishlist = [];
    appSettings.unlockedSkins = ['default'];
    appSettings.adminBypassSkins = [];
    appSettings.activeSkin = 'default';
    appSettings.highScores = { mystery: 0, chrono: 0, critic: 0 };
  }

  function clearLocalAccountData() {
    for (let i = 1; i <= 74; i++) {
      localStorage.removeItem('thomasMovieCollection_v' + i);
      localStorage.removeItem('thomasTop3_v' + i);
    }
    localStorage.removeItem('thomasWishlist_v74');
    localStorage.removeItem('cinecards_owner');
    localStorage.removeItem('cinecards_unsynced');
  }

  function todayLocalStr(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  // Encodage sûr pour un texte placé dans un onclick (gère les apostrophes)
  function encodeArg(text) { return encodeURIComponent(text).replace(/'/g, '%27'); }

  // --- DÉMARRAGE ET CONNEXION CLOUD ---
  document.addEventListener("DOMContentLoaded", () => {
    for (let i = 74; i >= 1; i--) {
      let oldData = JSON.parse(localStorage.getItem('thomasMovieCollection_v' + i));
      if (oldData && (oldData.length > 0 || i === 74)) {
        myMovies = oldData; myTop3 = JSON.parse(localStorage.getItem('thomasTop3_v' + i)) || myTop3;
        break;
      }
    }
    const savedWish = JSON.parse(localStorage.getItem('thomasWishlist_v74'));
    if (Array.isArray(savedWish)) myWishlist = savedWish;
    
    let oldSettings = JSON.parse(localStorage.getItem('thomasSettings_v73')) || JSON.parse(localStorage.getItem('thomasSettings_v72'));
    if (oldSettings && !localStorage.getItem('thomasSettings_v74')) {
       appSettings.skipAnimation = oldSettings.skipAnimation; appSettings.dateMode = oldSettings.dateMode;
       appSettings.searchMode = oldSettings.searchMode; appSettings.universeCounts = oldSettings.universeCounts; 
       appSettings.highScores = oldSettings.highScores || appSettings.highScores;
       appSettings.pseudo = oldSettings.pseudo || ""; appSettings.pin = oldSettings.pin || "";
    }
    if (!Array.isArray(appSettings.unlockedSkins)) appSettings.unlockedSkins = ['default'];
    if (!Array.isArray(appSettings.adminBypassSkins)) appSettings.adminBypassSkins = [];
    if (!appSettings.activeSkin) appSettings.activeSkin = 'default';
    applyActiveSkin();

    if(appSettings.pseudo && appSettings.pin) {
        document.getElementById('login-pseudo').value = appSettings.pseudo;
        document.getElementById('login-pin').value = appSettings.pin;
        attemptAuth('login');
    }

    const lastReadVersion = localStorage.getItem('cinecards_last_changelog');
    if (lastReadVersion === CURRENT_CHANGELOG_VERSION) {
      const badge = document.getElementById('changelog-badge');
      if (badge) badge.style.display = 'none';
    }
  });

  window.openChangelogModal = function() {
    document.getElementById('changelog-overlay').classList.add('show');
    localStorage.setItem('cinecards_last_changelog', CURRENT_CHANGELOG_VERSION);
    const badge = document.getElementById('changelog-badge');
    if (badge) badge.style.display = 'none';
  };

  window.closeChangelogModal = function() {
    document.getElementById('changelog-overlay').classList.remove('show');
  };

  // --- GESTION DU PANEL ADMIN ---
  window.openAdminModal = async function() {
    document.getElementById('admin-dashboard-overlay').classList.add('show');
    await loadAdminUsersList();
  };

  window.closeAdminModal = function() {
    document.getElementById('admin-dashboard-overlay').classList.remove('show');
  };

  window.loadAdminUsersList = async function() {
    const container = document.getElementById('admin-users-list-container');
    container.innerHTML = `<div style="text-align:center; color:var(--neon-blue); padding:20px;">Chargement des utilisateurs inscrits...</div>`;
    try {
      const snapshot = await db.collection('users').get();
      let users = [];
      snapshot.forEach(doc => users.push(doc.data()));

      if (users.length === 0) {
        container.innerHTML = `<p style="text-align:center; color:#888;">Aucun utilisateur enregistré.</p>`;
        return;
      }

      container.innerHTML = users.map(u => {
        const isMe = (u.pseudo === "Mr. Bonnet");
        const safePseudo = (u.pseudo || '').replace(/'/g, "\\'");
        const safePin = (u.pin || '').replace(/'/g, "\\'");
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(0,0,0,0.4); border:1px solid rgba(255,255,255,0.08); padding:12px 15px; border-radius:10px; margin-bottom:10px; flex-wrap:wrap; gap:10px;">
            <div>
              <div style="font-weight:bold; color:#fff; font-size:15px;">
                ${u.pseudo}
                ${isMe ? '<span style="color:var(--gold); font-size:12px;">(Admin Principal)</span>' : `<span style="color:var(--neon-blue); font-size:11px; margin-left:8px; background:rgba(var(--neon-blue-rgb),0.1); padding:2px 8px; border-radius:6px; border:1px solid rgba(var(--neon-blue-rgb),0.3);">🔑 PIN: <code>${u.pin || '???'}</code></span>`}
              </div>
              <div style="font-size:12px; color:rgba(255,255,255,0.6); margin-top:4px;">📚 ${u.totalCards || 0} cartes • 📺 ${u.totalHours || 0}h • 🏆 Mystère: ${u.hsMystery || 0} | Chrono: ${u.hsChrono || 0} | Critique: ${u.hsCritic || 0}</div>
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              <button onclick="resetUserPin('${safePseudo}', '${safePin}')" class="btn-sync" style="border-color:var(--neon-blue); color:var(--neon-blue); padding:5px 10px; font-size:11px; margin-bottom:0;" title="Modifier le code secret de ce joueur">🔑 Changer PIN</button>
              <button onclick="resetUserScores('${safePseudo}')" class="btn-sync" style="border-color:var(--gold); color:var(--gold); padding:5px 10px; font-size:11px; margin-bottom:0;" title="Remettre les scores d'arcade à zéro">🔄 Reset Scores</button>
              ${!isMe ? `<button onclick="deleteUserAccount('${safePseudo}')" class="btn-delete" style="padding:6px 12px;">Supprimer</button>` : `<span style="color:var(--success); font-size:12px; font-weight:bold;">Protégé</span>`}
            </div>
          </div>`;
      }).join('');
    } catch(e) {
      container.innerHTML = `<p style="text-align:center; color:var(--danger);">Erreur lors de la récupération de la liste.</p>`;
    }
  };

  window.backupAllAccounts = async function() {
    try {
      const [users, saves] = await Promise.all([db.collection('users').get(), db.collection('saves').get()]);
      const accounts = {};
      users.forEach(doc => { const { pin, ...profile } = doc.data(); accounts[doc.id] = { profile }; });
      saves.forEach(doc => { (accounts[doc.id] = accounts[doc.id] || {}).save = doc.data(); });
      const url = URL.createObjectURL(new Blob([JSON.stringify({ date: new Date().toISOString(), accounts })], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = `cine_cards_tous_les_comptes_${todayLocalStr()}.json`;
      document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url);
    } catch (e) {
      alert(`❌ Sauvegarde impossible : ${e.message}`);
    }
  };

  window.resetUserPin = async function(targetPseudo, currentPin) {
    const newPin = prompt(`🔑 Nouveau code secret (PIN) pour "${targetPseudo}" (3 caractères min.) :`, currentPin);
    if (newPin === null) return;
    const cleanPin = newPin.trim();
    if (cleanPin.length < 3) {
      alert("⚠️ Le code secret doit contenir au moins 3 caractères.");
      return;
    }
    try {
      await db.collection('users').doc(targetPseudo).set({ pin: cleanPin }, { merge: true });
      alert(`✅ Le code secret de "${targetPseudo}" est désormais : ${cleanPin}`);
      if (targetPseudo === appSettings.pseudo) {
        appSettings.pin = cleanPin;
        localStorage.setItem('thomasSettings_v74', JSON.stringify(appSettings));
      }
      await loadAdminUsersList();
    } catch (e) {
      alert(`❌ Erreur lors de la modification du PIN : ${e.message}`);
    }
  };

  window.resetUserScores = async function(targetPseudo) {
    if (!confirm(`Voulez-vous réinitialiser tous les scores d'arcade (Mystère, Chrono, Critique) de "${targetPseudo}" ?`)) return;
    try {
      await db.collection('users').doc(targetPseudo).set({
        hsMystery: 0,
        hsChrono: 0,
        hsCritic: 0
      }, { merge: true });
      alert(`✅ Scores d'arcade réinitialisés à 0 pour ${targetPseudo} !`);
      await loadAdminUsersList();
      if (targetPseudo === appSettings.pseudo) {
        appSettings.highScores = { mystery: 0, chrono: 0, critic: 0 };
        updateHighScoresDisplay();
      }
    } catch(e) {
      alert(`❌ Erreur : ${e.message}`);
    }
  };

  window.deleteUserAccount = async function(targetPseudo) {
    if (!confirm(`⚠️ Attention : Voulez-vous supprimer définitivement le compte "${targetPseudo}" ainsi que toutes ses données ?`)) return;
    try {
      await db.collection('users').doc(targetPseudo).delete();
      await db.collection('saves').doc(targetPseudo).delete();
      alert(`✅ Le compte "${targetPseudo}" a été supprimé avec succès.`);
      await loadAdminUsersList();
      loadGlobalLeaderboard();
    } catch(e) {
      alert(`❌ Erreur : ${e.message}`);
    }
  };

  window.attemptAuth = async function(action) {
      let pseudoInput = document.getElementById('login-pseudo').value.trim();
      const pin = document.getElementById('login-pin').value.trim();
      const status = document.getElementById('login-status');
      
      if (pseudoInput.length < 3 || pin.length < 3) { status.innerText = "Le pseudo et le mot de passe doivent faire 3 caractères min."; return; }
      
      document.getElementById('btn-login').disabled = true;
      document.getElementById('btn-register').disabled = true;
      status.innerText = "Connexion au Cloud Firebase en cours...";

      try {
          let resolvedPseudo = pseudoInput;
          let docRef = db.collection('users').doc(resolvedPseudo);
          let docSnap = await docRef.get();

          if (!docSnap.exists) {
              const allUsersSnap = await db.collection('users').get();
              const inputNorm = normalize(pseudoInput);
              allUsersSnap.forEach(d => {
                  if (!docSnap.exists && normalize(d.id) === inputNorm) {
                      docSnap = d;
                      resolvedPseudo = d.id;
                  }
              });
          }
          
          if (action === 'login') {
              if (docSnap.exists) {
                  const data = docSnap.data();
                  if (String(data.pin || '').trim() === pin) {
                      const saveSnap = await db.collection('saves').doc(resolvedPseudo).get();
                      // Ancien format : la collection était rangée dans la fiche utilisateur
                      const saveData = saveSnap.exists ? saveSnap.data() : (data.moviesStr ? data : null);
                      const cloud = {};
                      if (saveData) {
                          if (saveData.moviesStr) cloud.movies = JSON.parse(saveData.moviesStr);
                          if (saveData.top3Str) cloud.top3 = JSON.parse(saveData.top3Str);
                          if (saveData.wishlistStr) cloud.wishlist = JSON.parse(saveData.wishlistStr);
                      }

                      const owner = localStorage.getItem('cinecards_owner') || appSettings.pseudo;
                      let keepLocal = false;
                      if (owner && owner !== resolvedPseudo) {
                          if (hasLocalData()) keepRescueCopy(owner, myMovies, myTop3, myWishlist);
                          resetAccountData();
                      } else if (localStorage.getItem('cinecards_unsynced') === resolvedPseudo && saveData) {
                          keepLocal = confirm("Des changements faits sur cet appareil n'ont pas été enregistrés en ligne.\n\nOK = garder la version de CET APPAREIL\nAnnuler = reprendre la version EN LIGNE");
                          if (keepLocal) keepRescueCopy(resolvedPseudo + '_en_ligne', cloud.movies, cloud.top3, cloud.wishlist);
                          else keepRescueCopy(resolvedPseudo, myMovies, myTop3, myWishlist);
                      }

                      if (saveData && !keepLocal) {
                          if (cloud.movies) myMovies = cloud.movies;
                          if (cloud.top3) myTop3 = cloud.top3;
                          if (cloud.wishlist) myWishlist = cloud.wishlist;
                          if (Array.isArray(saveData.unlockedSkins)) appSettings.unlockedSkins = saveData.unlockedSkins;
                          if (Array.isArray(saveData.adminBypassSkins)) appSettings.adminBypassSkins = saveData.adminBypassSkins;
                          if (saveData.activeSkin) appSettings.activeSkin = saveData.activeSkin;
                          localStorage.removeItem('cinecards_unsynced');
                      }
                      cloudReady = true;
                      
                      appSettings.pseudo = resolvedPseudo;
                      appSettings.pin = data.pin;
                      document.getElementById('login-pseudo').value = resolvedPseudo;
                      appSettings.highScores = { mystery: data.hsMystery||0, chrono: data.hsChrono||0, critic: data.hsCritic||0 };
                      safeStore('cinecards_owner', resolvedPseudo);
                      if (keepLocal || (!saveSnap.exists && data.moviesStr)) { await syncProfileToCloud(true); }
                      finishLogin(`Connecté en tant que ${resolvedPseudo} ! Chargement...`);
                  } else {
                      status.innerText = `❌ Mot de passe incorrect pour "${resolvedPseudo}" !`;
                      document.getElementById('btn-login').disabled = false;
                      document.getElementById('btn-register').disabled = false;
                  }
              } else {
                  status.innerText = "❌ Ce compte n'existe pas. Vérifie l'orthographe !";
                  document.getElementById('btn-login').disabled = false;
                  document.getElementById('btn-register').disabled = false;
              }
          } else if (action === 'register') {
              if (docSnap.exists) {
                  status.innerText = `❌ Le pseudo "${resolvedPseudo}" est déjà pris ! Clique sur "Se connecter".`;
                  document.getElementById('btn-login').disabled = false;
                  document.getElementById('btn-register').disabled = false;
              } else {
                  const owner = localStorage.getItem('cinecards_owner') || appSettings.pseudo;
                  if (hasLocalData()) {
                      const importLocal = !owner && confirm("Des cartes sont déjà présentes sur cet appareil.\n\nOK = les mettre dans ce nouveau compte\nAnnuler = démarrer avec une collection vide");
                      if (!importLocal) { keepRescueCopy(owner, myMovies, myTop3, myWishlist); resetAccountData(); }
                  } else {
                      resetAccountData();
                  }
                  appSettings.pseudo = pseudoInput; appSettings.pin = pin;
                  cloudReady = true;
                  safeStore('cinecards_owner', pseudoInput);
                  saveDataLocalOnly();
                  const created = await syncProfileToCloud(true);
                  finishLogin(created ? "✅ Nouveau compte créé avec succès !" : "⚠️ Compte pas encore enregistré en ligne.");
              }
          }
      } catch(e) {
          console.error("Erreur Firebase:", e);
          const owner = localStorage.getItem('cinecards_owner') || appSettings.pseudo;
          if (owner && normalize(owner) !== normalize(pseudoInput)) {
              status.innerText = "❌ Erreur réseau : impossible de changer de compte pour le moment.";
              document.getElementById('btn-login').disabled = false;
              document.getElementById('btn-register').disabled = false;
              return;
          }
          finishLogin("Mode hors ligne activé.");
          showSyncWarning("Hors ligne : les changements restent sur cet appareil. Recharge la page quand le réseau revient.");
      }
  };

  function finishLogin(message) {
      document.getElementById('login-status').innerText = message;
      localStorage.setItem('thomasSettings_v74', JSON.stringify(appSettings));
      
      const uniqueMovies = []; const seenKeys = new Set();
      myMovies.forEach(movie => {
        const key = getMovieUniqueKey(movie);
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          if (movie.userNote === undefined) movie.userNote = "";
          if (movie.synopsis === undefined) movie.synopsis = "Clique sur 'Synchroniser les données'.";
          if (movie.type === 'Série') { if (!movie.seasonsData) { movie.seasonsData = []; movie.watchedEpisodes = {}; } }
          uniqueMovies.push(movie);
        }
      });
      myMovies = uniqueMovies;
      if (!Array.isArray(myWishlist)) myWishlist = [];
      if (!Array.isArray(appSettings.unlockedSkins)) appSettings.unlockedSkins = ['default'];
      if (!Array.isArray(appSettings.adminBypassSkins)) appSettings.adminBypassSkins = [];

      // Correction automatique si l'admin avait précédemment utilisé le bypass :
      // la quête reste non validée tant que les 20 films ne sont pas réellement atteints !
      if (appSettings.pseudo === "Mr. Bonnet") {
        const realXmasCount = detectChristmasMovies().length;
        if (realXmasCount < 20 && appSettings.unlockedSkins.includes('christmas')) {
          appSettings.unlockedSkins = appSettings.unlockedSkins.filter(s => s !== 'christmas');
          if (!appSettings.adminBypassSkins.includes('christmas')) {
            appSettings.adminBypassSkins.push('christmas');
          }
        }
      }

      const adminBtn = document.getElementById('admin-dash-btn');
      if (adminBtn) {
        if (appSettings.pseudo === "Mr. Bonnet") {
          adminBtn.style.display = 'flex';
        } else {
          adminBtn.style.display = 'none';
        }
      }
      
      setTimeout(() => {
          document.getElementById('login-overlay').classList.remove('show');
          document.getElementById('app-content').classList.add('loaded');
          saveDataLocalOnly(); applySettingsUI(); applyActiveSkin(); updateApp();
      }, 600);
  }

  window.logout = async function() {
      if (saveCloudTimeout) { clearTimeout(saveCloudTimeout); saveCloudTimeout = null; }
      const saved = await syncProfileToCloud(true);
      if (saved) {
          clearLocalAccountData();
          resetAccountData();
      } else if (!confirm("La sauvegarde en ligne a échoué.\nSe déconnecter quand même ? Tes données restent sur cet appareil.")) {
          return;
      }
      appSettings.pseudo = ""; appSettings.pin = "";
      safeStore('thomasSettings_v74', JSON.stringify(appSettings));
      window.location.reload();
  };

  function saveDataLocalOnly() {
      safeStore('thomasMovieCollection_v74', JSON.stringify(myMovies));
      safeStore('thomasTop3_v74', JSON.stringify(myTop3));
      safeStore('thomasWishlist_v74', JSON.stringify(myWishlist));
      safeStore('thomasSettings_v74', JSON.stringify(appSettings));
  }

  function scheduleCloudSync() {
      changeCounter++;
      if (appSettings.pseudo) safeStore('cinecards_unsynced', appSettings.pseudo);
      if (saveCloudTimeout) clearTimeout(saveCloudTimeout);
      saveCloudTimeout = setTimeout(() => {
          saveCloudTimeout = null;
          syncProfileToCloud(true);
      }, 1500);
  }

  function saveMoviesOnlyFast() {
      safeStore('thomasMovieCollection_v74', JSON.stringify(myMovies));
      scheduleCloudSync();
  }

  function saveWishlistFast(reRenderGrid = false) {
      safeStore('thomasWishlist_v74', JSON.stringify(myWishlist));
      updateWishlistCounters();
      if (reRenderGrid && document.getElementById('wishlist-overlay').classList.contains('show')) {
          renderWishlistGrid();
      }
      scheduleCloudSync();
  }

  function saveData() {
      saveDataLocalOnly();
      updateApp();
      scheduleCloudSync();
  }

  // Envoie immédiatement la sauvegarde en attente si l'onglet est fermé ou masqué
  document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && saveCloudTimeout) {
          clearTimeout(saveCloudTimeout); saveCloudTimeout = null;
          syncProfileToCloud(true);
      }
  });

  async function syncProfileToCloud(includeMovies = false) {
      if (!appSettings.pseudo || !appSettings.pin || !cloudReady) return false;
      const sentVersion = changeCounter;
      
      let totalMinutes = 0;
      myMovies.forEach(m => { 
        if (m.type === 'Série' && m.episodeRuntime) {
           let epsWatched = 0;
           if (m.watchedEpisodes) { for (let s in m.watchedEpisodes) { epsWatched += m.watchedEpisodes[s].length; } } 
           totalMinutes += m.episodeRuntime * epsWatched;
        } else if (m.runtime) { totalMinutes += m.runtime; }
      });
      let totalHours = Math.round(totalMinutes / 60);

      let payloadStats = {
          pseudo: appSettings.pseudo,
          pin: appSettings.pin,
          totalCards: myMovies.length,
          totalHours: totalHours,
          hsMystery: appSettings.highScores.mystery || 0,
          hsChrono: appSettings.highScores.chrono || 0,
          hsCritic: appSettings.highScores.critic || 0,
          lastUpdate: firebase.firestore.FieldValue.serverTimestamp(),
          moviesStr: firebase.firestore.FieldValue.delete(), 
          top3Str: firebase.firestore.FieldValue.delete()
      };

      try {
          // La collection est écrite AVANT d'effacer les anciens champs de la fiche utilisateur
          if (includeMovies) {
              let payloadSave = {
                moviesStr: JSON.stringify(myMovies),
                top3Str: JSON.stringify(myTop3),
                wishlistStr: JSON.stringify(myWishlist),
                unlockedSkins: appSettings.unlockedSkins || ['default'],
                adminBypassSkins: appSettings.adminBypassSkins || [],
                activeSkin: appSettings.activeSkin || 'default'
              };
              const size = new Blob(Object.values(payloadSave).map(v => JSON.stringify(v))).size;
              await withTimeout(db.collection('saves').doc(appSettings.pseudo).set(payloadSave, { merge: true }));
              if (size > 850000) showSyncWarning("⚠️ Ta sauvegarde approche la taille maximale (1 Mo). Exporte un backup.");
              else hideSyncWarning();
          } else {
              delete payloadStats.moviesStr;
              delete payloadStats.top3Str;
          }
          await withTimeout(db.collection('users').doc(appSettings.pseudo).set(payloadStats, { merge: true }));
          if (includeMovies && sentVersion === changeCounter) localStorage.removeItem('cinecards_unsynced');
          return true;
      } catch(e) {
          console.error("Erreur de sauvegarde Cloud:", e);
          showSyncWarning("❌ Sauvegarde en ligne impossible. Exporte un backup depuis l'onglet Gestion.");
          return false;
      }
  }

  window.loadGlobalLeaderboard = async function() {
      const container = document.getElementById('global-leaderboard-container');
      container.innerHTML = `<div style="grid-column: 1/-1; text-align:center; color:var(--neon-blue); font-family:'Rajdhani'; font-size:24px; margin-top:50px;">📡 Synchronisation avec le Cloud...</div>`;
      try {
          const snapshot = await db.collection('users').get();
          let users = []; snapshot.forEach(doc => users.push(doc.data()));
          
          if(users.length === 0) { container.innerHTML = `<div style="grid-column: 1/-1; text-align:center; color:#888;">Aucun joueur détecté.</div>`; return; }
          container.innerHTML = `
              ${generateRankCard("📚 Plus Grosse Collection", users, 'totalCards', 'Cartes', 'var(--neon-blue)')}
              ${generateRankCard("📺 Addict (Temps de visionnage)", users, 'totalHours', 'Heures', 'var(--neon-pink)')}
              ${generateRankCard("❓ L'Affiche Mystère", users, 'hsMystery', 'Pts', 'var(--neon-blue)')}
              ${generateRankCard("⏳ La Machine Temporelle", users, 'hsChrono', 'Pts', 'var(--neon-pink)')}
              ${generateRankCard("🎯 L'Œil du Critique", users, 'hsCritic', 'Pts', 'var(--gold)')}
          `;
      } catch(e) { container.innerHTML = `<div style="grid-column: 1/-1; text-align:center; color:var(--danger); margin-top:50px;">❌ Impossible de récupérer les données Cloud.</div>`; }
  };

  function generateRankCard(title, users, sortKey, unit, color) {
      let sorted = [...users].sort((a,b) => (b[sortKey] || 0) - (a[sortKey] || 0)).filter(u => u[sortKey] > 0).slice(0, 5);

      let listHtml = sorted.map((u, i) => {
          let badgeClass = i === 0 ? 'border-left: 4px solid var(--gold); background: rgba(255, 215, 0, 0.1); color: var(--gold); font-weight:bold;' : i === 1 ? 'border-left: 4px solid var(--silver); background: rgba(192, 192, 192, 0.1); color: var(--silver);' : i === 2 ? 'border-left: 4px solid var(--bronze); background: rgba(205, 127, 50, 0.1); color: var(--bronze);' : 'border-left: 4px solid rgba(255,255,255,0.2); color: #fff;';
          return `<div class="pf-player" role="button" tabindex="0" title="Voir le profil" onclick="openPlayerProfile('${encodeArg(u.pseudo || '')}')" style="display:flex; justify-content:space-between; align-items:center; padding:10px 15px; border-radius:8px; margin-bottom:8px; font-family:'Inter'; font-size:14px; background:rgba(0,0,0,0.5); border:1px solid rgba(255,255,255,0.05); ${badgeClass}"><span><strong>${i+1}.</strong>&nbsp;${u.pseudo}&nbsp;${u.pseudo === appSettings.pseudo ? '<i>(Toi)</i>' : ''}</span><strong>${u[sortKey]} ${unit}</strong></div>`;
      }).join('');
      if(sorted.length === 0) listHtml = `<div style="text-align:center; color:#888; font-size:12px; margin-top:20px;">Aucun record défini.</div>`;
      return `<div class="glass-panel" style="padding: 25px;"><h3 style="color:${color}; font-family:'Rajdhani'; text-transform:uppercase; margin-top:0; border-bottom:1px dashed rgba(255,255,255,0.2); padding-bottom:10px; font-size:22px; text-shadow: 0 0 10px ${color};">${title}</h3><div style="margin-top:15px;">${listHtml}</div></div>`;
  }

