  function updateApp() {
    renderAdminList();
    renderAll();
    renderPodiums();
    updateCollectionsTab();
    updateStats();
    checkArcadeAvailability();
    updateHighScoresDisplay();
    updateWishlistCounters();
    if (document.getElementById('wishlist-overlay').classList.contains('show')) {
      populateWishlistGenreFilter();
      renderWishlistGrid();
    }
    if (document.getElementById('christmas-overlay').classList.contains('show')) {
      renderChristmasModal();
    }
  }

  function applySettingsUI() {
    const dateInput = document.getElementById('m-unlock'); const dateLabel = document.getElementById('date-label');
    if (appSettings.dateMode === 'auto') { dateInput.style.display = 'none'; dateInput.required = false; dateLabel.innerHTML = 'Date de visionnage <span style="color:var(--neon-pink);">(Automatique)</span>'; } 
    else { dateInput.style.display = 'block'; dateInput.required = true; dateLabel.innerText = 'Date de visionnage (Exigée: Mois Année)'; }

    const precContainer = document.getElementById('precision-fields-container');
    const precBadge = document.getElementById('precision-badge');
    if (precContainer && precBadge) {
      if (appSettings.precisionMode) {
        precContainer.classList.add('active');
        precBadge.style.display = 'inline';
      } else {
        precContainer.classList.remove('active');
        precBadge.style.display = 'none';
        if (!selectedTmdbTarget || !selectedTmdbTarget.fromWishlist) {
          clearSelectedTmdbTarget();
        }
        const drop = document.getElementById('tmdb-live-results');
        if (drop) drop.classList.remove('active');
      }
    }
  }

  function openSettingsModal() {
    document.getElementById('setting-skip-anim').checked = appSettings.skipAnimation;
    if (document.getElementById('setting-precision-mode')) {
      document.getElementById('setting-precision-mode').checked = !!appSettings.precisionMode;
    }
    if (appSettings.dateMode === 'auto') document.getElementById('setting-date-auto').checked = true;
    else document.getElementById('setting-date-manual').checked = true;
    let sMode = appSettings.searchMode || 'multi';
    if(document.getElementById('setting-search-' + sMode)) document.getElementById('setting-search-' + sMode).checked = true;
    document.getElementById('settings-overlay').classList.add('show');
  }

  function closeSettingsModal() { document.getElementById('settings-overlay').classList.remove('show'); }

  function saveSettings() {
    appSettings.skipAnimation = document.getElementById('setting-skip-anim').checked;
    if (document.getElementById('setting-precision-mode')) {
      appSettings.precisionMode = document.getElementById('setting-precision-mode').checked;
    }
    appSettings.dateMode = document.getElementById('setting-date-auto').checked ? 'auto' : 'manual';
    const searchRadios = document.getElementsByName('searchMode');
    for (let r of searchRadios) { if (r.checked) { appSettings.searchMode = r.value; break; } }
    localStorage.setItem('thomasSettings_v74', JSON.stringify(appSettings));
    applySettingsUI();
    closeSettingsModal();
  }

  const COLLECTION_TABS = ['films', 'series', 'collections'];
  let lastCollectionTab = 'films';

  function openCollectionTab() { switchTab(lastCollectionTab); }

  function closeNavMenu() {
    document.getElementById('app-header').classList.remove('menu-open');
    document.getElementById('nav-more-btn').setAttribute('aria-expanded', 'false');
  }

  function toggleNavMenu(event) {
    event.stopPropagation();
    const open = document.getElementById('app-header').classList.toggle('menu-open');
    document.getElementById('nav-more-btn').setAttribute('aria-expanded', String(open));
  }

  // Ferme le menu « Plus » après un choix ou un clic ailleurs
  document.addEventListener('click', closeNavMenu);

  function switchTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    const targetTab = document.getElementById('tab-' + tabName);
    if (targetTab) targetTab.classList.add('active');
    document.querySelectorAll('[data-tabs]').forEach(btn => btn.classList.toggle('active', btn.dataset.tabs.split(' ').includes(tabName)));
    const inCollection = COLLECTION_TABS.includes(tabName);
    if (inCollection) lastCollectionTab = tabName;
    document.getElementById('subnav').hidden = !inCollection;
    closeNavMenu();
    if(tabName === 'vitrine') { renderPodiums(); checkArcadeAvailability(); updateHighScoresDisplay(); }
    if(tabName === 'classement') { loadGlobalLeaderboard(); }
    if(tabName === 'radar') { loadRadarData(false); }
    if(tabName === 'profil') { loadProfile(); }
    if(document.body.classList.contains('theme-christmas')) { setTimeout(scanPhysicsColliders, 60); }
  }

  function updateHighScoresDisplay() {
    if (!appSettings.highScores) appSettings.highScores = { mystery: 0, chrono: 0, critic: 0 };
    document.getElementById('hs-mystery').innerText = `🏆 MAX: ${appSettings.highScores.mystery}`;
    document.getElementById('hs-chrono').innerText = `🏆 MAX: ${appSettings.highScores.chrono}`;
    document.getElementById('hs-critic').innerText = `🏆 MAX: ${appSettings.highScores.critic}`;
  }

  function exportData() {
    const data = {
      movies: myMovies,
      top3: myTop3,
      wishlist: myWishlist,
      unlockedSkins: appSettings.unlockedSkins || ['default'],
      adminBypassSkins: appSettings.adminBypassSkins || [],
      activeSkin: appSettings.activeSkin || 'default'
    };
    const jsonStr = JSON.stringify(data);
    const blob = new Blob([jsonStr], { type: "application/json" }); const url = URL.createObjectURL(blob);
    const downloadAnchorNode = document.createElement('a'); downloadAnchorNode.href = url; downloadAnchorNode.download = "cine_cards_sauvegarde.json";
    document.body.appendChild(downloadAnchorNode); downloadAnchorNode.click(); document.body.removeChild(downloadAnchorNode); URL.revokeObjectURL(url);
  }

  function importData(event) {
    const file = event.target.files[0]; if (!file) return; const reader = new FileReader();
    reader.onload = function(e) {
      try {
        const importedData = JSON.parse(e.target.result);
        if (!Array.isArray(importedData.movies)) { alert("❌ Ce fichier n'est pas un backup Ciné Cards."); return; }
        if (!confirm(`Remplacer ta collection (${myMovies.length} cartes) par le backup (${importedData.movies.length} cartes) ?`)) return;
        keepRescueCopy(appSettings.pseudo, myMovies, myTop3, myWishlist);
        {
          myMovies = importedData.movies;
          if (importedData.top3) myTop3 = importedData.top3;
          if (Array.isArray(importedData.wishlist)) myWishlist = importedData.wishlist;
          if (Array.isArray(importedData.unlockedSkins)) appSettings.unlockedSkins = importedData.unlockedSkins;
          if (Array.isArray(importedData.adminBypassSkins)) appSettings.adminBypassSkins = importedData.adminBypassSkins;
          if (importedData.activeSkin) appSettings.activeSkin = importedData.activeSkin;
          applyActiveSkin();
          saveData();
          alert("✅ Sauvegarde (collection, top 3, liste de souhaits et skins) restaurée et synchronisée avec le Cloud !");
        }
      } catch (err) { alert("❌ Erreur de lecture."); }
    };
    reader.readAsText(file); event.target.value = '';
  }

