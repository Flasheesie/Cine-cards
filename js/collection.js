  // --- RENDU & MODALS (OPTIMISÉ DOM CHIRURGICAL) ---
  function getAwardsHTML(awardsArray) { if (!awardsArray) return ''; if (typeof awardsArray === 'string') { if(awardsArray.trim() === '') return ''; return `<ul class="awards-list"><li>🏆 ${awardsArray.replace('🏆 ', '')}</li></ul>`; } if (Array.isArray(awardsArray) && awardsArray.length > 0) { const listItems = awardsArray.map(a => `<li>🏆 ${a}</li>`).join(''); return `<ul class="awards-list">${listItems}</ul>`; } return ''; }

  window.debouncedGallerySearch = function(type) {
    clearTimeout(galleryDebounceTimers[type]);
    galleryDebounceTimers[type] = setTimeout(() => {
      if (type === 'Film') renderGallery('Film', 'gallery-films', 'sort-select-films', 'search-filter-films');
      else renderGallery('Série', 'gallery-series', 'sort-select-series', 'search-filter-series');
    }, 100);
  };

  function getSeriesProgressInfo(movie) {
    if (!movie.seasonsData || movie.seasonsData.length === 0) {
      return { percentage: 0, badgeText: 'À SYNCHRONISER', isUnsynced: true };
    }
    let completedSeasons = 0;
    const totalSeasons = movie.seasonsData.length;
    movie.seasonsData.forEach(season => {
      const w = (movie.watchedEpisodes && movie.watchedEpisodes[season.s]) || [];
      if (season.e > 0 && w.length === season.e) completedSeasons++;
    });
    const percentage = totalSeasons > 0 ? (completedSeasons / totalSeasons) * 100 : 0;
    return { percentage, badgeText: `👁️ ${completedSeasons}/${totalSeasons} S`, isUnsynced: false };
  }

  function renderAll() {
    renderGallery('Film', 'gallery-films', 'sort-select-films', 'search-filter-films');
    renderGallery('Série', 'gallery-series', 'sort-select-series', 'search-filter-series');
  }

  function renderGallery(type, containerId, sortId, searchId) {
    const gallery = document.getElementById(containerId);
    if (!gallery) return;
    let sortedMovies = myMovies.map((movie, originalIndex) => ({ movie, originalIndex })).filter(item => item.movie.type === type);
    const searchVal = normalize(document.getElementById(searchId)?.value || '');
    if (searchVal) {
      sortedMovies = sortedMovies.filter(item => normalize(item.movie.title).includes(searchVal));
    }
    const sortValue = document.getElementById(sortId)?.value || 'default';
    if (sortValue === 'title-asc') sortedMovies.sort((a, b) => a.movie.title.localeCompare(b.movie.title));
    else if (sortValue === 'rarity-desc') {
      const scores = { legendaire: 4, epique: 3, rare: 2, commune: 1 };
      sortedMovies.sort((a, b) => scores[b.movie.rarity] - scores[a.movie.rarity]);
    } else if (sortValue === 'year-asc') {
      sortedMovies.sort((a, b) => parseInt(a.movie.year || 9999) - parseInt(b.movie.year || 9999));
    }

    const htmlChunks = sortedMovies.map(item => {
      const movie = item.movie;
      // Affiches plus légères sur petit écran
      const thumb = window.matchMedia('(max-width: 760px)').matches ? String(movie.poster).replace('/t/p/w500/', '/t/p/w342/') : movie.poster;
      const index = item.originalIndex;
      const uniTag = movie.universe ? `<div class="universe-tag">${movie.universe.replace(' Collection', '')}</div>` : '';
      const isSerie = movie.type === 'Série';
      const typeLabel = isSerie ? 'Créateur' : 'Réal';
      const typeClass = isSerie ? 'serie-text' : '';
      const badgeHTML = isSerie ? `<div class="media-badge badge-serie">📺 Série</div>` : `<div class="media-badge badge-film">🎬 Film</div>`;
      const animClass = (getMovieUniqueKey(movie) === recentlyAddedKey && !appSettings.skipAnimation) ? 'new-card-anim' : '';
      let epBadge = '';
      let percentage = 100;
      if (isSerie) {
        const prog = getSeriesProgressInfo(movie);
        percentage = prog.percentage;
        epBadge = prog.isUnsynced
          ? `<div class="episodes-badge" id="gallery-ep-badge-${index}" style="background:#ff4c4c;">À SYNCHRONISER</div>`
          : `<div class="episodes-badge" id="gallery-ep-badge-${index}">${prog.badgeText}</div>`;
      }
      return `<div class="card-container ${animClass}" onclick="openModal(${index})"><div class="card"><div class="card-face card-front ${movie.rarity} ${isSerie ? 'in-progress' : ''}" style="background-image: url('${thumb}');">${badgeHTML}${epBadge}</div><div id="gallery-front-fill-${index}" class="card-face card-front ${movie.rarity}" style="background-image: url('${thumb}'); clip-path: inset(calc(100% - ${percentage}%) 0 0 0);">${badgeHTML}${epBadge}</div><div class="card-face card-back ${movie.rarity}"><h4>${movie.title}</h4><div class="info" style="text-align:center;">${uniTag}<p><span class="${typeClass}">${typeLabel}:</span> ${movie.director}</p><p><span>Année:</span> ${movie.year} <span class="rating-badge">★ ${movie.rating}</span></p><p><span>Genre:</span> ${movie.genre}</p></div><div class="unlock">🔓 <strong>Visionné le :</strong><br>${movie.unlockDate}</div></div></div></div>`;
    });

    gallery.innerHTML = htmlChunks.join('');
    if (type === 'Série' || type === 'Film') {
      setTimeout(() => { recentlyAddedKey = null; }, 100);
    }
  }

  function openModal(index) {
    const movie = myMovies[index];
    const uniTag = movie.universe ? `<div class="universe-tag">${movie.universe.replace(' Collection', '')}</div>` : '';
    const isSerie = movie.type === 'Série';
    const typeLabel = isSerie ? 'Créateur' : 'Réal';
    const typeClass = isSerie ? 'serie-text' : '';
    const badgeHTML = isSerie ? `<div class="media-badge badge-serie">📺 Série</div>` : `<div class="media-badge badge-film">🎬 Film</div>`;
    const awardsHTML = getAwardsHTML(movie.awards);
    const synopsisText = movie.synopsis || "Clique sur 'Synchroniser les données'.";
    const userNoteText = movie.userNote || "";
    const notesHiddenClass = notesVisible ? '' : 'hidden';
    const toggleButtonText = notesVisible ? '📝 Masquer les notes' : '📝 Afficher les notes';
    let epBadge = '';
    let percentage = 100;
    let btnManager = '';
    if (isSerie) {
      btnManager = `<button class="btn-sync" style="border-color: var(--neon-pink); color: var(--neon-pink); font-size: 12px; padding: 6px 12px; margin-top: 10px;" onclick="openEpisodeManager(${index})">📺 Gérer les épisodes</button>`;
      const prog = getSeriesProgressInfo(movie);
      percentage = prog.percentage;
      epBadge = prog.isUnsynced
        ? `<div class="episodes-badge" id="modal-ep-badge" style="background:#ff4c4c;">À SYNCHRONISER</div>`
        : `<div class="episodes-badge" id="modal-ep-badge">${prog.badgeText}</div>`;
    }
    const fullModalHTML = `<div class="modal-container-box"><button class="btn-toggle-notes" id="btn-toggle-notes" onclick="toggleNotes()">${toggleButtonText}</button><div class="modal-wrapper"><div class="modal-notes ${notesHiddenClass}" id="modal-notes-panel"><h3>📝 Mes Notes <span id="note-save-indicator" style="font-size:11px; color:var(--success); font-weight:normal;">✔ Synchronisé</span></h3><textarea class="post-it" placeholder="Écris tes critiques..." oninput="saveNote(${index}, this.value)">${userNoteText}</textarea><span style="font-size: 10px; color: #888; margin-top: 5px; text-align:right;">* Sauvegarde instantanée locale & Cloud</span></div><div class="modal-card-container"><div class="card"><div class="card-face card-front ${movie.rarity} ${isSerie ? 'in-progress' : ''}" style="background-image: url('${movie.poster}');">${badgeHTML}${epBadge}</div><div id="modal-front-fill" class="card-face card-front ${movie.rarity}" style="background-image: url('${movie.poster}'); clip-path: inset(calc(100% - ${percentage}%) 0 0 0);">${badgeHTML}${epBadge}</div><div class="card-face card-back ${movie.rarity}"><h4>${movie.title}</h4><div class="info" style="text-align:center;">${uniTag}<p><span class="${typeClass}">${typeLabel} :</span> ${movie.director}</p><p><span>Année :</span> ${movie.year} <span class="rating-badge">★ ${movie.rating}</span></p><p><span>Genre :</span> ${movie.genre}</p>${btnManager}</div>${awardsHTML}<div class="unlock">🔓 <strong>Visionné le :</strong><br>${movie.unlockDate}</div><p class="quote">"${movie.quote}"</p></div></div></div><div class="modal-synopsis"><h3>Synopsis</h3><p>${synopsisText}</p></div></div></div>`;
    document.getElementById('modal-content-area').innerHTML = fullModalHTML;
    document.getElementById('card-modal-overlay').classList.add('show');
  }
  
  window.saveNote = function(index, text) { 
      if (myMovies[index]) { 
          myMovies[index].userNote = text; 
          saveMoviesOnlyFast();
          const ind = document.getElementById('note-save-indicator');
          if (ind) {
              ind.textContent = '💾 Sauvegardé';
              ind.style.color = 'var(--gold)';
              clearTimeout(ind._timer);
              ind._timer = setTimeout(() => {
                  ind.textContent = '✔ Synchronisé';
                  ind.style.color = 'var(--success)';
              }, 900);
          }
      } 
  };

  function toggleNotes() {
    notesVisible = !notesVisible;
    const panel = document.getElementById('modal-notes-panel');
    const btn = document.getElementById('btn-toggle-notes');
    if (panel) panel.classList.toggle('hidden', !notesVisible);
    if (btn) btn.textContent = notesVisible ? '📝 Masquer les notes' : '📝 Afficher les notes';
  }

  function closeModal() { document.getElementById('card-modal-overlay').classList.remove('show'); setTimeout(() => { document.getElementById('modal-content-area').innerHTML = ''; }, 250); }
  document.getElementById('card-modal-overlay').addEventListener('click', function(e) { if (e.target === this) closeModal(); });

  // --- GESTIONNAIRE D'ÉPISODES ULTRA-RÉACTIF (0ms DOM PATCH) ---
  window.openEpisodeManager = function(index) {
    const overlay = document.getElementById('episode-manager-overlay');
    const content = document.getElementById('episode-manager-content');
    const titleObj = document.getElementById('episode-manager-title');
    let movie = myMovies[index];
    titleObj.innerText = `Épisodes : ${movie.title}`;
    content.dataset.activeIndex = index;

    if (!movie.seasonsData || movie.seasonsData.length === 0) {
      content.innerHTML = `<p style="text-align:center; color:#888; margin-top:50px;">Aucune donnée de saison.</p>`;
    } else {
      let html = '<div class="seasons-container">';
      movie.seasonsData.forEach(season => {
        let sNum = season.s;
        let epCount = season.e;
        let watched = (movie.watchedEpisodes && movie.watchedEpisodes[sNum]) || [];
        html += `<div class="season-col"><div style="flex-shrink:0; display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;"><h4 style="margin:0; color:var(--neon-blue); font-family:'Rajdhani'; font-size: 18px;">Saison ${sNum}</h4><button onclick="toggleAllEpisodes(${index}, ${sNum})" style="background:var(--glass-bg); border:1px solid var(--neon-pink); border-radius:5px; color:var(--neon-pink); cursor:pointer; font-size:10px; padding:3px 6px;">TOUT</button></div><div class="episodes-list" id="ep-list-s${sNum}">`;
        for (let e = 1; e <= epCount; e++) {
          let isW = watched.includes(e);
          let btnClass = isW ? 'ep-btn watched' : 'ep-btn';
          let icon = isW ? '✔ ' : '';
          html += `<button id="ep-btn-s${sNum}-e${e}" class="${btnClass}" onclick="toggleEpisode(${index}, ${sNum}, ${e})">${icon}S${sNum} E${e}</button>`;
        }
        html += `</div></div>`;
      });
      html += '</div>';
      content.innerHTML = html;
    }
    overlay.classList.add('show');
  };

  window.closeEpisodeManager = function() {
    document.getElementById('episode-manager-overlay').classList.remove('show');
  };

  function patchSeriesProgressFast(mIndex) {
    const movie = myMovies[mIndex];
    if (!movie) return;
    const prog = getSeriesProgressInfo(movie);

    const modalFill = document.getElementById('modal-front-fill');
    if (modalFill) modalFill.style.clipPath = `inset(calc(100% - ${prog.percentage}%) 0 0 0)`;

    const modalBadge = document.getElementById('modal-ep-badge');
    if (modalBadge && !prog.isUnsynced) modalBadge.textContent = prog.badgeText;

    const modalCardBadges = document.querySelectorAll('.modal-card-container .episodes-badge');
    modalCardBadges.forEach(b => { if (!prog.isUnsynced) b.textContent = prog.badgeText; });

    const galFill = document.getElementById(`gallery-front-fill-${mIndex}`);
    if (galFill) galFill.style.clipPath = `inset(calc(100% - ${prog.percentage}%) 0 0 0)`;

    const galBadge = document.getElementById(`gallery-ep-badge-${mIndex}`);
    if (galBadge && !prog.isUnsynced) galBadge.textContent = prog.badgeText;

    updateStats();
    saveMoviesOnlyFast();
  }
  
  window.toggleEpisode = function(mIndex, sNum, eNum) { 
      let movie = myMovies[mIndex]; 
      if (!movie.watchedEpisodes) movie.watchedEpisodes = {};
      if (!movie.watchedEpisodes[sNum]) movie.watchedEpisodes[sNum] = []; 
      let arr = movie.watchedEpisodes[sNum]; 
      let idx = arr.indexOf(eNum); 
      let nowWatched = false;
      if (idx > -1) {
          arr.splice(idx, 1);
      } else {
          arr.push(eNum);
          nowWatched = true;
      }

      const btn = document.getElementById(`ep-btn-s${sNum}-e${eNum}`);
      if (btn) {
          btn.classList.toggle('watched', nowWatched);
          btn.textContent = `${nowWatched ? '✔ ' : ''}S${sNum} E${eNum}`;
      }

      patchSeriesProgressFast(mIndex);
  };
  
  window.toggleAllEpisodes = function(mIndex, sNum) { 
      let movie = myMovies[mIndex]; 
      if (!movie.watchedEpisodes) movie.watchedEpisodes = {};
      if (!movie.watchedEpisodes[sNum]) movie.watchedEpisodes[sNum] = []; 
      let season = movie.seasonsData.find(s => s.s === sNum); 
      if (!season) return;

      const selectAll = movie.watchedEpisodes[sNum].length !== season.e;
      movie.watchedEpisodes[sNum] = selectAll ? Array.from({length: season.e}, (_, i) => i + 1) : [];

      const listEl = document.getElementById(`ep-list-s${sNum}`);
      if (listEl) {
          const btns = listEl.querySelectorAll('.ep-btn');
          btns.forEach((b, idx) => {
              const epNum = idx + 1;
              b.classList.toggle('watched', selectAll);
              b.textContent = `${selectAll ? '✔ ' : ''}S${sNum} E${epNum}`;
          });
      }

      patchSeriesProgressFast(mIndex);
  };

  // --- SYSTÈME DE PODIUMS TOP 3 & RECHERCHE RAPIDE (SUPPORT MULTI-VERSIONS) ---
  function ensureValidTop3() {
    if (!myTop3 || typeof myTop3 !== 'object') myTop3 = { Film: [null, null, null], Série: [null, null, null] };
    if (!Array.isArray(myTop3['Film'])) myTop3['Film'] = [null, null, null];
    if (!Array.isArray(myTop3['Série'])) myTop3['Série'] = [null, null, null];
  }

  function renderPodiums() {
    ensureValidTop3();
    renderPodiumCategory('Film', 'podium-films');
    renderPodiumCategory('Série', 'podium-series');
  }

  function renderPodiumCategory(type, containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    let html = '';
    const ranks = [2, 1, 3];

    ranks.forEach(rank => {
      const selectedToken = myTop3[type][rank - 1];
      const movie = findMovieByPodiumToken(type, selectedToken);

      let cssClass = rank === 1 ? 'step-1' : (rank === 2 ? 'step-2' : 'step-3');
      let color = rank === 1 ? 'var(--gold)' : (rank === 2 ? 'var(--silver)' : 'var(--bronze)');

      if (movie) {
        let displayTitle = movie.title.length > 15 ? movie.title.substring(0, 13) + '...' : movie.title;
        html += `
          <div class="podium-place">
            <div class="podium-poster" style="background-image: url('${movie.poster}'); border-color: ${color};" onclick="openPodiumSelector('${type}', ${rank})" title="Changer le Top ${rank}">
              <button class="podium-remove-btn" onclick="event.stopPropagation(); removePodiumItem('${type}', ${rank})" title="Retirer du podium">✕</button>
            </div>
            <div style="font-size: 11px; margin-bottom: 5px; font-weight:bold; color: #fff; text-align:center;" title="${movie.title.replace(/"/g, '&quot;')} (${movie.year})">${displayTitle}</div>
            <div class="podium-step ${cssClass}">${rank}</div>
          </div>`;
      } else {
        html += `
          <div class="podium-place">
            <div class="podium-poster podium-empty" onclick="openPodiumSelector('${type}', ${rank})" title="Choisir le Top ${rank}">
              <span>+</span>
            </div>
            <div style="font-size: 11px; margin-bottom: 5px; font-weight:bold; color: #888; text-align:center;">Vide</div>
            <div class="podium-step ${cssClass}">${rank}</div>
          </div>`;
      }
    });
    container.innerHTML = html;
  }

  window.handleQuickPodiumSearch = function(type, query) {
    const drop = document.getElementById(`quick-drop-${type}`);
    if (!drop) return;
    const cleanQ = normalize(query);

    if (!cleanQ) {
      drop.classList.remove('active');
      drop.innerHTML = '';
      return;
    }

    const matches = myMovies
      .map((movie, idx) => ({ movie, idx }))
      .filter(item => item.movie.type === type && normalize(item.movie.title).includes(cleanQ))
      .slice(0, 8);

    if (matches.length === 0) {
      drop.innerHTML = `<div style="padding: 12px; text-align: center; color: #888; font-size: 12px;">Aucun(e) ${type.toLowerCase()} trouvé(e) dans ta collection.</div>`;
      drop.classList.add('active');
      return;
    }

    drop.innerHTML = matches.map(({ movie, idx }) => `
      <div class="podium-drop-item">
        <div class="podium-drop-info">
          <img src="${movie.poster}" alt="">
          <div>
            <div class="podium-drop-title">${movie.title}</div>
            <div style="font-size: 10px; color: #888;">${movie.year || ''} • ★ ${movie.rating || '-'}</div>
          </div>
        </div>
        <div class="podium-drop-btns">
          <button class="podium-rank-btn r1" onclick="assignPodiumByIndex('${type}', 1, ${idx})">#1</button>
          <button class="podium-rank-btn r2" onclick="assignPodiumByIndex('${type}', 2, ${idx})">#2</button>
          <button class="podium-rank-btn r3" onclick="assignPodiumByIndex('${type}', 3, ${idx})">#3</button>
        </div>
      </div>
    `).join('');

    drop.classList.add('active');
  };

  window.assignPodiumByIndex = function(type, rank, movieIndex) {
    ensureValidTop3();
    const movie = myMovies[movieIndex];
    if (!movie) return;

    const rankIndex = rank - 1;
    const newToken = getPodiumToken(movie);
    myTop3[type] = myTop3[type].map((t, i) => (t && isMovieMatchingPodiumToken(movie, t) && i !== rankIndex) ? null : t);
    myTop3[type][rankIndex] = newToken;

    const input = document.getElementById(`quick-search-${type}`);
    const drop = document.getElementById(`quick-drop-${type}`);
    if (input) input.value = '';
    if (drop) drop.classList.remove('active');

    localStorage.setItem('thomasTop3_v74', JSON.stringify(myTop3));
    renderPodiums();
    scheduleCloudSync();
    closePodiumSelector();
  };

  window.removePodiumItem = function(type, rank) {
    ensureValidTop3();
    myTop3[type][rank - 1] = null;
    localStorage.setItem('thomasTop3_v74', JSON.stringify(myTop3));
    renderPodiums();
    scheduleCloudSync();
  };

  window.openPodiumSelector = function(type, rank) {
    currentPodiumSelectionType = type;
    currentPodiumSelectionRank = rank;
    document.getElementById('selector-title').innerText = `Sélectionne le Top ${rank} (${type})`;
    const searchInput = document.getElementById('podium-modal-search');
    if (searchInput) searchInput.value = '';
    renderPodiumModalGrid('');
    document.getElementById('podium-selection-overlay').classList.add('show');
    if (searchInput) setTimeout(() => searchInput.focus(), 80);
  };

  window.renderPodiumModalGrid = function(query = '') {
    const grid = document.getElementById('selector-grid');
    if (!grid || !currentPodiumSelectionType) return;

    const cleanQ = normalize(query);
    const options = myMovies
      .map((movie, idx) => ({ movie, idx }))
      .filter(item => item.movie.type === currentPodiumSelectionType && (!cleanQ || normalize(item.movie.title).includes(cleanQ)))
      .sort((a, b) => a.movie.title.localeCompare(b.movie.title));

    if (options.length === 0) {
      grid.innerHTML = `<p style="color:#888; grid-column: 1 / -1; text-align:center; margin-top: 30px;">Aucun(e) ${currentPodiumSelectionType.toLowerCase()} correspondant(e).</p>`;
      return;
    }

    grid.innerHTML = options.map(({ movie, idx }) => {
      let displayTitle = movie.title.length > 15 ? movie.title.substring(0, 13) + '...' : movie.title;
      return `
        <div class="selector-item" style="background-image: url('${movie.poster}');" onclick="assignPodiumByIndex('${currentPodiumSelectionType}', ${currentPodiumSelectionRank}, ${idx})">
          <div class="selector-title">${displayTitle} (${movie.year})</div>
        </div>`;
    }).join('');
  };

  window.closePodiumSelector = function() {
    document.getElementById('podium-selection-overlay').classList.remove('show');
    currentPodiumSelectionType = null;
    currentPodiumSelectionRank = null;
  };

  document.addEventListener('click', function(e) {
    ['Film', 'Série'].forEach(type => {
      const box = document.getElementById(`quick-box-${type}`);
      const drop = document.getElementById(`quick-drop-${type}`);
      if (box && drop && !box.contains(e.target)) {
        drop.classList.remove('active');
      }
    });
  });
  document.getElementById('podium-selection-overlay').addEventListener('click', function(e) { if (e.target === this) closePodiumSelector(); });

  window.debouncedCollectionsSearch = function() {
    clearTimeout(collectionsSearchTimer);
    collectionsSearchTimer = setTimeout(() => updateCollectionsTab(), 110);
  };

  function updateCollectionsTab() {
    const uniMap = {}; const dirMap = {};
    myMovies.forEach(m => { let assignedUniverse = null; let assignedMax = 0; let searchString = ((m.universe || "") + " " + (m.title || "")).toLowerCase(); for (const [superName, data] of Object.entries(SUPER_UNIVERSES)) { if (matchesUniverse(searchString, data.localKeys)) { assignedUniverse = superName; assignedMax = data.max; break; } } if (!assignedUniverse && m.universe) { assignedUniverse = m.universe.replace(' Collection', ''); assignedMax = m.universeTotal || 0; } if (assignedUniverse) { if (!uniMap[assignedUniverse]) { uniMap[assignedUniverse] = { count: 0, max: assignedMax }; } uniMap[assignedUniverse].count++; if (m.universeTotal > uniMap[assignedUniverse].max) { uniMap[assignedUniverse].max = m.universeTotal; } } if (m.director && m.director !== "Inconnu") { const dirs = m.director.split(', '); dirs.forEach(d => { const key = d.trim(); if (!dirMap[key]) dirMap[key] = { count: 0, total: m.directorTotal || 0 }; dirMap[key].count++; if (m.directorTotal > dirMap[key].total) dirMap[key].total = m.directorTotal; }); } });
    let universesArray = []; for (const [name, data] of Object.entries(uniMap)) { let maxVal = SUPER_UNIVERSES[name] ? SUPER_UNIVERSES[name].max : data.max; if (appSettings.universeCounts && appSettings.universeCounts[name]) { maxVal = appSettings.universeCounts[name]; } let finalTotal = Math.max(data.count, maxVal); let percentage = Math.min(Math.round((data.count / finalTotal) * 100), 100); universesArray.push({ name, count: data.count, total: finalTotal, percentage }); }
    let directorsArray = []; for (const [name, data] of Object.entries(dirMap)) { let finalTotal = Math.max(data.total > 0 ? data.total : data.count, data.count); let percentage = Math.min(Math.round((data.count / finalTotal) * 100), 100); directorsArray.push({ name, count: data.count, total: finalTotal, percentage }); }
    const searchInput = document.getElementById('search-filter-collections'); const searchVal = normalize(searchInput ? searchInput.value : ""); if (searchVal) { universesArray = universesArray.filter(u => normalize(u.name).includes(searchVal)); directorsArray = directorsArray.filter(d => normalize(d.name).includes(searchVal)); }
    const sortInput = document.getElementById('sort-select-collections'); const sortVal = sortInput ? sortInput.value : 'count-desc'; const sortFn = (a, b) => { if (sortVal === 'name-asc') return a.name.localeCompare(b.name); if (sortVal === 'count-desc') { if (b.count !== a.count) return b.count - a.count; return a.name.localeCompare(b.name); } if (sortVal === 'percent-desc') { if (b.percentage !== a.percentage) return b.percentage - a.percentage; return b.count - a.count; } return 0; };
    universesArray.sort(sortFn); directorsArray.sort(sortFn);
    document.getElementById('collections-universes').innerHTML = universesArray.map(u => createProgressBar(u.name, u.count, u.total, 'openUniverseBinder')).join('') || "<p style='color:#888;'>Aucune saga trouvée.</p>";
    document.getElementById('collections-directors').innerHTML = directorsArray.map(d => createProgressBar(d.name, d.count, d.total, 'openDirectorBinder')).join('') || "<p style='color:#888;'>Aucun réalisateur trouvé.</p>";
  }

  function createProgressBar(label, watched, total, clickAction) {
    const percentage = Math.min(Math.round((watched / total) * 100), 100);
    const onClickAttr = clickAction ? `onclick="${clickAction}('${label.replace(/'/g, "\\'")}')" class="progress-hover"` : '';
    const cursorStyle = clickAction ? 'cursor:pointer;' : '';
    return `<div class="progress-block" ${onClickAttr} style="${cursorStyle}"><div class="progress-header"><span>${label}</span><span>${watched}/${total} (${percentage}%)</span></div><div class="progress-bar-bg"><div class="progress-bar-fill" style="width: ${percentage}%;"></div></div></div>`;
  }

  window.closeBinder = function() { document.getElementById('collection-binder-overlay').classList.remove('show'); setTimeout(() => { document.getElementById('collection-binder-content').innerHTML = ''; }, 250); }
  document.getElementById('collection-binder-overlay').addEventListener('click', function(e) { if (e.target === this) closeBinder(); });

  window.openDirectorBinder = async function(directorName) {
    const overlay = document.getElementById('collection-binder-overlay');
    const content = document.getElementById('collection-binder-content');
    overlay.classList.add('show');
    content.innerHTML = `<div style="text-align:center; padding-top:20%;"><h2 style="color:var(--neon-blue); font-family:'Rajdhani';">Scan des archives de ${directorName}...</h2><p style="color:var(--neon-pink); animation: pulse 1s infinite;">Connexion à TMDB en cours</p></div>`;

    try {
      const searchRes = await fetch(`https://api.themoviedb.org/3/search/person?api_key=${API_KEY}&query=${encodeURIComponent(directorName)}&language=fr-FR`);
      const searchData = await searchRes.json();
      if(!searchData.results || searchData.results.length === 0) { content.innerHTML = `<h2 style="color:#ff4c4c; text-align:center; margin-top:20%;">Réalisateur introuvable sur les serveurs.</h2>`; return; }
      const personId = searchData.results[0].id;
      const creditsRes = await fetch(`https://api.themoviedb.org/3/person/${personId}/combined_credits?api_key=${API_KEY}&language=fr-FR`);
      const creditsData = await creditsRes.json();
      const rawCredits = creditsData.crew.filter(c => c.job === 'Director' || c.job === 'Creator' || c.job === 'Series Director');
      
      const uniqueCredits = []; const seenIds = new Set();
      rawCredits.forEach(c => { if(!seenIds.has(c.id)) { seenIds.add(c.id); uniqueCredits.push(c); } });
      uniqueCredits.sort((a, b) => { const dateA = a.release_date || a.first_air_date || '9999'; const dateB = b.release_date || b.first_air_date || '9999'; return dateA.localeCompare(dateB); });

      let html = `<div style="text-align:center; margin-bottom: 40px; margin-top: 20px;"><h2 style="font-family:'Rajdhani'; color:var(--neon-pink); text-transform:uppercase; font-size:36px; margin:0; text-shadow: 0 0 10px var(--neon-pink);">Classeur : ${directorName}</h2><p style="color:#888; font-size:14px; text-transform:uppercase; letter-spacing:2px;">Filmographie Complète & Chronologique</p></div><div class="gallery" style="gap: 35px 20px;">`;

      uniqueCredits.forEach(credit => {
        const title = credit.title || credit.name; const year = (credit.release_date || credit.first_air_date || 'N/A').split('-')[0];
        let posterUrl = credit.poster_path ? `https://image.tmdb.org/t/p/w500${credit.poster_path}` : 'https://via.placeholder.com/500x750/0a0a16/555?text=Affiche+Inconnue';
        const cleanCreditTitle = normalize(title); const itemPosterHash = credit.poster_path ? credit.poster_path.split('/').pop() : null;
        
        const userMovie = myMovies.find(m => {
            if (m.tmdbId && credit.id && m.tmdbId === credit.id) return true;
            if (itemPosterHash && m.poster && m.poster.includes(itemPosterHash)) return true;
            if (normalize(m.title) === cleanCreditTitle) { let mYear = parseInt(m.year); let iYear = parseInt(year); if (!isNaN(mYear) && !isNaN(iYear) && Math.abs(mYear - iYear) <= 2) return true; return m.director.includes(directorName); }
            return false;
        });

        if(userMovie) {
          const badgeHTML = userMovie.type === 'Série' ? `<div class="media-badge badge-serie">📺 Série</div>` : `<div class="media-badge badge-film">🎬 Film</div>`;
          const index = myMovies.indexOf(userMovie);
          let percentage = 100; let epBadge = '';
          if (userMovie.type === 'Série') {
             const prog = getSeriesProgressInfo(userMovie);
             percentage = prog.percentage;
             if (!prog.isUnsynced) epBadge = `<div class="episodes-badge">${prog.badgeText}</div>`;
          }
          html += `<div style="display: flex; flex-direction: column;"><div class="card-container" onclick="closeBinder(); openModal(${index})"><div class="card" style="transform: none;"><div class="card-face card-front ${userMovie.rarity} ${userMovie.type === 'Série' ? 'in-progress' : ''}" style="background-image: url('${userMovie.poster}');">${badgeHTML} ${epBadge}</div><div class="card-face card-front ${userMovie.rarity}" style="background-image: url('${userMovie.poster}'); clip-path: inset(calc(100% - ${percentage}%) 0 0 0);">${badgeHTML} ${epBadge}</div></div></div><div style="text-align:center; margin-top:12px; font-size:14px; color:var(--neon-blue); font-family:'Rajdhani'; font-weight:bold; text-shadow:0 0 5px var(--neon-blue); text-transform:uppercase;">✔ Vu en ${userMovie.unlockDate}</div></div>`;
        } else {
          html += `<div style="display: flex; flex-direction: column;"><div class="card-container" style="cursor: default;"><div class="card" style="transform: none;"><div class="card-face card-front" style="background-image: url('${posterUrl}'); filter: grayscale(100%) brightness(0.25); border: 2px dashed rgba(255,255,255,0.2);"></div><div style="position:absolute; top:50%; left:50%; transform:translate(-50%, -50%); text-align:center; width:100%; z-index:5;"><div style="font-size:24px; margin-bottom:5px;">🔒</div><div style="color:var(--text-main); font-family:'Inter'; font-weight:bold; font-size:13px; text-shadow:0 0 5px #000; padding:0 10px; line-height:1.2;">${title}</div><div style="color:var(--neon-pink); font-size:12px; font-weight:bold; margin-top:8px; font-family:'Rajdhani'; text-shadow:0 0 5px var(--neon-pink);">${year}</div></div></div></div><div style="text-align:center; margin-top:12px; font-size:12px; color:#555; font-family:'Rajdhani'; font-weight:bold; text-transform:uppercase;">Non visionné</div></div>`;
        }
      });
      html += `</div>`;
      content.innerHTML = html;
    } catch(e) { console.error(e); content.innerHTML = `<h2 style="color:#ff4c4c; text-align:center; margin-top:20%;">Erreur lors de la récupération du classeur.</h2>`; }
  }

  window.openUniverseBinder = async function(universeName) {
    const overlay = document.getElementById('collection-binder-overlay');
    const content = document.getElementById('collection-binder-content');
    overlay.classList.add('show');
    content.innerHTML = `<div style="text-align:center; padding-top:20%;"><h2 style="color:var(--neon-blue); font-family:'Rajdhani';">Scan des archives de ${universeName}...</h2><p style="color:var(--neon-pink); animation: pulse 1s infinite;">Épuration des données (Filtre anti-doublons et making-of)</p></div>`;

    try {
      let items = []; const conf = SUPER_UNIVERSES[universeName]; let fetchPromises = [];
      if (conf) {
          if (conf.type === "keyword") {
              for(let p=1; p<=5; p++) {
                  fetchPromises.push(fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&with_keywords=${conf.id}&language=fr-FR&page=${p}`).then(r=>r.json()).then(d=>d.results ? d.results.map(x=>({...x, media_type:'movie'})) : []));
                  fetchPromises.push(fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&with_keywords=${conf.id}&language=fr-FR&page=${p}`).then(r=>r.json()).then(d=>d.results ? d.results.map(x=>({...x, media_type:'tv'})) : []));
              }
          } else if (conf.type === "company") {
              for(let p=1; p<=6; p++) {
                  fetchPromises.push(fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&with_companies=${conf.id}&language=fr-FR&page=${p}`).then(r=>r.json()).then(d=>d.results ? d.results.map(x=>({...x, media_type:'movie'})) : []));
                  fetchPromises.push(fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&with_companies=${conf.id}&language=fr-FR&page=${p}`).then(r=>r.json()).then(d=>d.results ? d.results.map(x=>({...x, media_type:'tv'})) : []));
              }
          } else if (conf.type === "collections") {
              for (let cid of conf.ids) { fetchPromises.push(fetch(`https://api.themoviedb.org/3/collection/${cid}?api_key=${API_KEY}&language=fr-FR`).then(r=>r.json()).then(d=>d.parts ? d.parts.map(x=>({...x, media_type:'movie'})) : [])); }
              if (conf.extraQueries) {
                  for (let q of conf.extraQueries) {
                      fetchPromises.push(fetch(`https://api.themoviedb.org/3/search/multi?api_key=${API_KEY}&query=${encodeURIComponent(q)}&language=fr-FR`).then(r=>r.json()).then(d=>{ if(!d.results) return []; let best = d.results.find(x => normalize(x.name || x.title) === normalize(q)); if(best) return [best]; const valid = d.results.filter(x => x.media_type === 'tv' || x.media_type === 'movie'); return valid.length > 0 ? [valid[0]] : []; }));
                  }
              }
          } else if (conf.type === "queries") {
              for (let q of conf.queries) { fetchPromises.push(fetch(`https://api.themoviedb.org/3/search/multi?api_key=${API_KEY}&query=${encodeURIComponent(q)}&language=fr-FR`).then(r=>r.json()).then(d=>{ const valid = (d.results || []).filter(r => r.media_type === 'movie' || r.media_type === 'tv'); return valid.length > 0 ? [valid[0]] : []; })); }
          }
      } else {
          const searchRes = await fetch(`https://api.themoviedb.org/3/search/collection?api_key=${API_KEY}&query=${encodeURIComponent(universeName)}&language=fr-FR`);
          const searchData = await searchRes.json();
          if (searchData.results && searchData.results.length > 0) {
              const collId = searchData.results[0].id;
              fetchPromises.push(fetch(`https://api.themoviedb.org/3/collection/${collId}?api_key=${API_KEY}&language=fr-FR`).then(r=>r.json()).then(d=>d.parts ? d.parts.map(x=>({...x, media_type:'movie'})) : []));
          }
      }

      const resultsArrays = await Promise.all(fetchPromises);
      items = resultsArrays.flat();

      const JUNK = ["lego", "makingof", "assembled", "marvelstudioslegends", "robotchicken", "phineasetferb", "phineasandferb", "familyguy", "holidayspecial", "thepitch", "tagscenes", "bloopers", "vintage", "behindthescenes", "liveat", "inconcert", "directorscut", "broll", "empireofdreams", "empiredesreves", "chroniquesdeyoda", "menacepadawan", "freemaker", "droidtales", "allstars", "marveloneshot", "lesmakingof", "marvelstudiosrassemble"];
      
      items = items.filter(r => {
          if (r.media_type !== 'movie' && r.media_type !== 'tv') return false;
          const t = normalize(r.title || r.name || ""); const orig = normalize(r.original_title || r.original_name || "");
          if (conf && conf.mustContain && conf.mustContain.length > 0) { const hasMatch = conf.mustContain.some(term => t.includes(normalize(term)) || orig.includes(normalize(term))); if (!hasMatch) return false; }
          if (JUNK.some(j => t.includes(normalize(j)) || orig.includes(normalize(j)))) return false;
          if (r.genre_ids && (r.genre_ids.includes(99) || r.genre_ids.includes(10767))) return false; 
          if (r.popularity < 5 && (conf && (conf.type === 'company' || conf.type === 'keyword'))) return false;
          return true;
      });

      myMovies.forEach(m => {
          let belongs = false;
          if (conf) {
              let searchString = ((m.universe || "") + " " + (m.title || "")).toLowerCase();
              if (matchesUniverse(searchString, conf.localKeys)) belongs = true;
          } else { if (m.universe && m.universe.replace(' Collection', '') === universeName) belongs = true; }
          
          if (belongs) {
              const cleanT = normalize(m.title); const mYear = parseInt(m.year);
              const isThere = items.find(i => {
                 if (m.tmdbId && i.id && m.tmdbId === i.id) return true;
                 const iPosterHash = i.poster_path ? i.poster_path.split('/').pop() : null;
                 if (iPosterHash && m.poster && m.poster.includes(iPosterHash)) return true;
                 const iYear = parseInt((i.release_date || i.first_air_date || 'N/A').split('-')[0]);
                 if (normalize(i.title || i.name) === cleanT) { if (!isNaN(mYear) && !isNaN(iYear) && Math.abs(mYear - iYear) <= 2) return true; }
                 return false;
              });
              if (!isThere) { items.push({ id: m.tmdbId, title: m.title, name: m.title, release_date: m.year ? `${m.year}-01-01` : null, first_air_date: m.year ? `${m.year}-01-01` : null, poster_path: m.poster.replace('https://image.tmdb.org/t/p/w500', ''), media_type: m.type === 'Film' ? 'movie' : 'tv' }); }
          }
      });

      const uniqueItems = []; const seenPosters = new Set(); const seenKeys = new Set();
      items.forEach(c => {
          const t = normalize(c.title || c.name);
          const y = (c.release_date || c.first_air_date || 'N/A').split('-')[0];
          const key = `${t}|${c.media_type}|${y}`;
          const p = c.poster_path;
          let isDuplicate = false;
          if (p && seenPosters.has(p)) isDuplicate = true;
          else if (t !== "" && seenKeys.has(key)) isDuplicate = true;
          if(!isDuplicate) { if (p) seenPosters.add(p); if (t) seenKeys.add(key); uniqueItems.push(c); }
      });
      uniqueItems.sort((a, b) => { const dateA = a.release_date || a.first_air_date || '9999'; const dateB = b.release_date || b.first_air_date || '9999'; return dateA.localeCompare(dateB); });

      let html = `<div style="text-align:center; margin-bottom: 40px; margin-top: 20px;"><h2 style="font-family:'Rajdhani'; color:var(--neon-pink); text-transform:uppercase; font-size:36px; margin:0; text-shadow: 0 0 10px var(--neon-pink);">Saga : ${universeName}</h2><p style="color:#888; font-size:14px; text-transform:uppercase; letter-spacing:2px;">Chronologie Complète de l'Univers</p></div><div class="gallery" style="gap: 35px 20px;">`;
      if(uniqueItems.length === 0) { html += `<p style="color:#888; width:100%; text-align:center;">Aucune donnée trouvée sur les serveurs.</p>`; }

      uniqueItems.forEach(item => {
          const title = item.title || item.name; const year = (item.release_date || item.first_air_date || 'N/A').split('-')[0];
          let posterUrl = item.poster_path ? item.poster_path : '';
          if(posterUrl && !posterUrl.startsWith('http')) posterUrl = `https://image.tmdb.org/t/p/w500${posterUrl}`;
          if(!posterUrl) posterUrl = 'https://via.placeholder.com/500x750/0a0a16/555?text=Affiche+Inconnue';
          const cleanItemTitle = normalize(title); const itemPosterHash = item.poster_path ? item.poster_path.split('/').pop() : null;
          
          let userMovie = myMovies.find(m => {
             if (m.tmdbId && item.id && m.tmdbId === item.id) return true;
             if (itemPosterHash && m.poster && m.poster.includes(itemPosterHash)) return true;
             if (normalize(m.title) === cleanItemTitle) {
                let mYear = parseInt(m.year); let iYear = parseInt(year);
                if (!isNaN(mYear) && !isNaN(iYear) && Math.abs(mYear - iYear) <= 2) return true;
             }
             return false;
          });

          if(userMovie) {
              const badgeHTML = userMovie.type === 'Série' ? `<div class="media-badge badge-serie">📺 Série</div>` : `<div class="media-badge badge-film">🎬 Film</div>`;
              const index = myMovies.indexOf(userMovie);
              let percentage = 100; let epBadge = '';
              if (userMovie.type === 'Série') {
                 const prog = getSeriesProgressInfo(userMovie);
                 percentage = prog.percentage;
                 if (!prog.isUnsynced) epBadge = `<div class="episodes-badge">${prog.badgeText}</div>`;
              }
              html += `<div style="display: flex; flex-direction: column;"><div class="card-container" onclick="closeBinder(); openModal(${index})"><div class="card" style="transform: none;"><div class="card-face card-front ${userMovie.rarity} ${userMovie.type === 'Série' ? 'in-progress' : ''}" style="background-image: url('${userMovie.poster}');">${badgeHTML} ${epBadge}</div><div class="card-face card-front ${userMovie.rarity}" style="background-image: url('${userMovie.poster}'); clip-path: inset(calc(100% - ${percentage}%) 0 0 0);">${badgeHTML} ${epBadge}</div></div></div><div style="text-align:center; margin-top:12px; font-size:14px; color:var(--neon-blue); font-family:'Rajdhani'; font-weight:bold; text-shadow:0 0 5px var(--neon-blue); text-transform:uppercase;">✔ Vu en ${userMovie.unlockDate}</div></div>`;
          } else {
              html += `<div style="display: flex; flex-direction: column;"><div class="card-container" style="cursor: default;"><div class="card" style="transform: none;"><div class="card-face card-front" style="background-image: url('${posterUrl}'); filter: grayscale(100%) brightness(0.25); border: 2px dashed rgba(255,255,255,0.2);"></div><div style="position:absolute; top:50%; left:50%; transform:translate(-50%, -50%); text-align:center; width:100%; z-index:5;"><div style="font-size:24px; margin-bottom:5px;">🔒</div><div style="color:var(--text-main); font-family:'Inter'; font-weight:bold; font-size:13px; text-shadow:0 0 5px #000; padding:0 10px; line-height:1.2;">${title}</div><div style="color:var(--neon-pink); font-size:12px; font-weight:bold; margin-top:8px; font-family:'Rajdhani'; text-shadow:0 0 5px var(--neon-pink);">${year}</div></div></div></div><div style="text-align:center; margin-top:12px; font-size:12px; color:#555; font-family:'Rajdhani'; font-weight:bold; text-transform:uppercase;">Non visionné</div></div>`;
          }
      });
      html += `</div>`;
      content.innerHTML = html;
    } catch(e) { console.error(e); content.innerHTML = `<h2 style="color:#ff4c4c; text-align:center; margin-top:20%;">Erreur lors de la récupération de l'univers.</h2>`; }
  }

  function updateStats() { document.getElementById('stat-total').innerText = myMovies.length; let totalMinutes = 0; myMovies.forEach(m => { if (m.type === 'Série' && m.episodeRuntime) { let epsWatched = 0; if (m.watchedEpisodes) { for (let s in m.watchedEpisodes) { epsWatched += m.watchedEpisodes[s].length; } } else if (m.episodesWatched !== undefined) { epsWatched = m.episodesWatched; } totalMinutes += m.episodeRuntime * epsWatched; } else if (m.runtime) { totalMinutes += m.runtime; } }); document.getElementById('stat-runtime').innerText = Math.round(totalMinutes / 60) + " h"; if (myMovies.length > 0) { const counts = {}; let maxCount = 0; let topDirector = "-"; myMovies.forEach(m => { if (m.director && m.director !== "Inconnu") { const dirs = m.director.split(', '); dirs.forEach(d => { counts[d] = (counts[d] || 0) + 1; if (counts[d] > maxCount) { maxCount = counts[d]; topDirector = d; } }); } }); if (maxCount > 0) document.getElementById('stat-director').innerHTML = `${topDirector}<div style="font-size: 18px; color: #e0e6ed; text-shadow: none; margin-top: 5px;">(${maxCount} visionnages)</div>`; else document.getElementById('stat-director').innerText = "-"; } else { document.getElementById('stat-director').innerText = "-"; } }

  window.debouncedAdminSearch = function() {
    clearTimeout(adminSearchTimer);
    adminSearchTimer = setTimeout(() => renderAdminList(), 100);
  };

  function renderAdminList() {
    const listContainer = document.getElementById('admin-movie-list');
    if (!listContainer) return;
    const searchVal = normalize(document.getElementById('admin-search-input')?.value || '');
    let moviesToRender = myMovies.map((movie, index) => ({ movie, index }));
    if (searchVal) {
      moviesToRender = moviesToRender.filter(item => normalize(item.movie.title).includes(searchVal) || String(item.movie.year).includes(searchVal));
    }
    listContainer.innerHTML = moviesToRender.map(item =>
      `<div class="movie-list-item"><div><strong>${item.movie.title}</strong> <span style="color:#888; font-size:12px;">(${item.movie.type} - ${item.movie.year})</span></div><button class="btn-delete" onclick="deleteMovie(${item.index})">Effacer</button></div>`
    ).join('');
  }

  window.deleteMovie = function(index) {
    if(confirm("Détruire cette carte ?")) {
      const targetMovie = myMovies[index];
      const movieType = targetMovie.type;
      ensureValidTop3();
      myTop3[movieType] = myTop3[movieType].map(token => isMovieMatchingPodiumToken(targetMovie, token) ? null : token);
      myMovies.splice(index, 1);
      saveData();
    }
  }

