  // =========================================================================
  // --- MOTEUR RADAR DES SORTIES & RECOMMANDATIONS SUR MESURE (ÉPURÉ) ---
  // =========================================================================
  let currentRadarChannel = 'all';
  let radarMemoryCache = {
    timestamp: 0,
    sequelsItems: null,
    forYouItems: null,
    channels: {}
  };
  let radarProviderLogoCache = {};

  function formatFrenchDate(dateStr) {
    if (!dateStr) return 'Date à venir';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const months = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
    const mIdx = parseInt(parts[1], 10) - 1;
    return `${parseInt(parts[2], 10)} ${months[mIdx] || parts[1]} ${parts[0]}`;
  }

  function getCountdownBadge(dateStr) {
    if (!dateStr) return { text: '📅 Prochainement', cls: 'pill-upcoming', diffDays: 999 };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(dateStr + 'T00:00:00');
    const diffDays = Math.round((target - today) / (1000 * 60 * 60 * 24));

    if (diffDays === 0) return { text: '🔥 Aujourd\'hui !', cls: 'pill-soon', diffDays };
    if (diffDays > 0 && diffDays <= 7) return { text: `⏳ J-${diffDays}`, cls: 'pill-soon', diffDays };
    if (diffDays > 7) return { text: `📅 J-${diffDays}`, cls: 'pill-upcoming', diffDays };
    if (diffDays >= -21) return { text: `🎬 Sorti`, cls: 'pill-out', diffDays };
    return { text: `📅 ${formatFrenchDate(dateStr)}`, cls: 'pill-out', diffDays };
  }

  function isAlreadyOwnedOrWished(tmdbId, cardType) {
    const owned = myMovies.some(m => m.type === cardType && m.tmdbId === tmdbId);
    const wished = myWishlist.some(w => w.type === cardType && w.tmdbId === tmdbId);
    return { owned, wished };
  }

  // Construit le profil de goûts 100% personnel (sans jamais utiliser movie.rating qui est la note publique TMDB)
  function buildPersonalTasteProfile() {
    const genreWeights = {};
    const directorCounts = {};
    const activeUniverses = new Set();
    const anchorItems = [];

    ensureValidTop3();
    ['Film', 'Série'].forEach(type => {
      (myTop3[type] || []).forEach((token, rankIdx) => {
        const m = findMovieByPodiumToken(type, token);
        if (m) {
          const boost = rankIdx === 0 ? 6 : (rankIdx === 1 ? 4.5 : 3.5);
          if (m.genre) {
            m.genre.split('/').forEach(g => {
              const cleanG = g.trim();
              if (cleanG) genreWeights[cleanG] = (genreWeights[cleanG] || 0) + boost;
            });
          }
          if (m.tmdbId) {
            anchorItems.push({ tmdbId: m.tmdbId, mediaType: m.type === 'Film' ? 'movie' : 'tv', title: m.title, reasonLabel: `Dans l'esprit de ton Top #${rankIdx + 1} (${m.title})`, weight: boost });
          }
        }
      });
    });

    myMovies.forEach(m => {
      let itemWeight = 1.0;
      if (m.type === 'Série' && m.seasonsData && m.seasonsData.length > 0) {
        const prog = getSeriesProgressInfo(m);
        if (prog.percentage >= 90) itemWeight = 2.4;
        else if (prog.percentage >= 40) itemWeight = 1.5;
      }

      if (m.genre) {
        m.genre.split('/').forEach(g => {
          const cleanG = g.trim();
          if (cleanG) genreWeights[cleanG] = (genreWeights[cleanG] || 0) + itemWeight;
        });
      }

      if (m.director && m.director !== 'Inconnu') {
        m.director.split(', ').forEach(d => {
          const dirName = d.trim();
          if (dirName) directorCounts[dirName] = (directorCounts[dirName] || 0) + 1;
        });
      }

      const searchStr = ((m.universe || '') + ' ' + (m.title || '')).toLowerCase();
      for (const [uniName, conf] of Object.entries(SUPER_UNIVERSES)) {
        if (matchesUniverse(searchStr, conf.localKeys)) {
          activeUniverses.add(uniName);
        }
      }
    });

    myWishlist.forEach(w => {
      if ((w.hype || 2) === 3) {
        (w.genres || []).forEach(g => {
          genreWeights[g] = (genreWeights[g] || 0) + 2.5;
        });
        if (w.tmdbId && anchorItems.length < 6) {
          anchorItems.push({ tmdbId: w.tmdbId, mediaType: w.mediaType || (w.type === 'Film' ? 'movie' : 'tv'), title: w.title, reasonLabel: `Proche de ta Hype 🔥🔥🔥 (${w.title})`, weight: 2.5 });
        }
      }
    });

    if (anchorItems.length < 4) {
      myMovies.slice(0, 4).forEach(m => {
        if (m.tmdbId && !anchorItems.some(a => a.tmdbId === m.tmdbId)) {
          anchorItems.push({ tmdbId: m.tmdbId, mediaType: m.type === 'Film' ? 'movie' : 'tv', title: m.title, reasonLabel: `Proche de "${m.title}"`, weight: 1.5 });
        }
      });
    }

    const topGenres = Object.entries(genreWeights).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]);
    const topDirectors = Object.entries(directorCounts).filter(x => x[1] >= 2).sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);

    return { genreWeights, topGenres, topDirectors, activeUniverses, anchorItems: anchorItems.slice(0, 4) };
  }

  async function fetchWatchProvidersFR(mediaType, tmdbId) {
    const cacheKey = `${mediaType}_${tmdbId}`;
    if (radarProviderLogoCache[cacheKey]) return radarProviderLogoCache[cacheKey];

    try {
      const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}/watch/providers?api_key=${API_KEY}`);
      const data = await res.json();
      const fr = data.results && data.results.FR;
      if (!fr) {
        radarProviderLogoCache[cacheKey] = [];
        return [];
      }
      const providers = fr.flatrate || fr.free || fr.ads || fr.rent || [];
      const unique = [];
      const seen = new Set();
      providers.forEach(p => {
        if (!seen.has(p.provider_id)) {
          seen.add(p.provider_id);
          unique.push({ name: p.provider_name, logo: `https://image.tmdb.org/t/p/w45${p.logo_path}` });
        }
      });
      radarProviderLogoCache[cacheKey] = unique.slice(0, 3);
      return radarProviderLogoCache[cacheKey];
    } catch (e) {
      return [];
    }
  }

  window.loadRadarData = async function(forceRefresh = false) {
    const now = Date.now();
    const isFresh = !forceRefresh && radarMemoryCache.timestamp && (now - radarMemoryCache.timestamp < 1000 * 60 * 30);

    if (forceRefresh) {
      radarMemoryCache = { timestamp: 0, sequelsItems: null, forYouItems: null, channels: {} };
    }

    const statusEl = document.getElementById('radar-cache-status');
    if (statusEl) {
      statusEl.innerText = isFresh ? '⚡ Cache actif' : '📡 Synchronisation TMDB...';
    }

    await Promise.all([
      loadRadarChannelReleases(currentRadarChannel, isFresh),
      loadFavoriteSequelsTracker(isFresh),
      loadThreeRecommendedItems(isFresh)
    ]);

    radarMemoryCache.timestamp = Date.now();
    if (statusEl) {
      const d = new Date();
      statusEl.innerText = `Mis à jour à ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  };

  // --- ZONE 1 (HAUT) : EN SALLE / RÉCEMMENT SORTIS + CALENDRIER GÉANT DES SORTIES ---
  let currentRadarFormat = 'movie'; // 'movie' | 'tv'
  let radarHideOwned = false;
  let radarRecentCollapsed = false;
  let radarCalYear = new Date().getFullYear();
  let radarCalMonth = new Date().getMonth(); // 0..11
  let radarDayLookupMap = {};

  window.selectRadarChannel = function(channel, btnEl) {
    currentRadarChannel = channel;
    document.querySelectorAll('#radar-provider-bar .radar-chip-btn').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    if (channel === 'cinema' && currentRadarFormat !== 'movie') {
      currentRadarFormat = 'movie';
      document.querySelectorAll('#radar-format-group .radar-seg-btn').forEach(b => b.classList.remove('active'));
      const mBtn = document.getElementById('btn-radar-fmt-movie');
      if (mBtn) mBtn.classList.add('active');
    }
    loadRadarChannelReleases(channel, true);
  };

  window.setRadarFormatFilter = function(fmt, btnEl) {
    currentRadarFormat = fmt;
    document.querySelectorAll('#radar-format-group .radar-seg-btn').forEach(b => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    if (radarMemoryCache.channels[currentRadarChannel]) {
      renderRadarAllZones(currentRadarChannel, radarMemoryCache.channels[currentRadarChannel]);
    }
  };



  window.toggleRadarHideOwned = function() {
    radarHideOwned = !radarHideOwned;
    const btn = document.getElementById('btn-radar-hide-owned');
    if (btn) {
      btn.classList.toggle('active', radarHideOwned);
      btn.innerText = radarHideOwned ? '👁️ Vus masqués' : '👁️ Masquer les vus';
    }
    if (radarMemoryCache.channels[currentRadarChannel]) {
      renderRadarAllZones(currentRadarChannel, radarMemoryCache.channels[currentRadarChannel]);
    }
  };

  window.toggleRadarRecentSection = function() {
    radarRecentCollapsed = !radarRecentCollapsed;
    const body = document.getElementById('radar-recent-body');
    const btn = document.getElementById('btn-radar-toggle-recent');
    if (body) body.style.display = radarRecentCollapsed ? 'none' : 'block';
    if (btn) btn.innerText = radarRecentCollapsed ? '▼ Afficher' : '▲ Réduire';
  };

  window.shiftRadarCalendarMonth = function(delta) {
    const d = new Date(radarCalYear, radarCalMonth + delta, 1);
    radarCalYear = d.getFullYear();
    radarCalMonth = d.getMonth();
    if (radarMemoryCache.channels[currentRadarChannel]) {
      renderGiantCalendar(radarMemoryCache.channels[currentRadarChannel]);
    }
  };

  window.jumpRadarCalendarMonth = function(year, month) {
    radarCalYear = year;
    radarCalMonth = month;
    if (radarMemoryCache.channels[currentRadarChannel]) {
      renderGiantCalendar(radarMemoryCache.channels[currentRadarChannel]);
    }
  };

  window.closeRadarDayModal = function() {
    const ov = document.getElementById('radar-day-overlay');
    if (ov) ov.classList.remove('show');
    setTimeout(() => {
      const c = document.getElementById('radar-day-content');
      if (c) c.innerHTML = '';
    }, 200);
  };

  document.getElementById('radar-day-overlay').addEventListener('click', function(e) {
    if (e.target === this) closeRadarDayModal();
  });

  window.openRadarDayModal = function(dateKey) {
    const items = radarDayLookupMap[dateKey] || [];
    const ov = document.getElementById('radar-day-overlay');
    const content = document.getElementById('radar-day-content');
    if (!ov || !content || items.length === 0) return;

    content.innerHTML = `
      <div class="radar-day-modal">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid rgba(255,255,255,0.1); padding-bottom:10px;">
          <h3 style="margin:0; font-family:'Rajdhani'; font-size:26px; color:var(--neon-blue); text-transform:uppercase; letter-spacing:1.5px;">📅 Sorties du ${formatFrenchDate(dateKey)} (${items.length})</h3>
        </div>
        <div id="radar-day-modal-grid" class="radar-grid"></div>
      </div>`;
    renderRadarCardsGrid('radar-day-modal-grid', items, false);
    ov.classList.add('show');
  };

  function dedupeAndSortChrono(list, minDate, maxDate) {
    const seen = new Set();
    const cleaned = [];
    for (const item of list) {
      if (!item || !item.id || !item.poster_path) continue;
      const d = item.release_date || item.first_air_date || '';
      if (!d || d < minDate || d > maxDate) continue;
      const key = `${item.media_type}_${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      cleaned.push(item);
    }
    return cleaned.sort((a, b) => {
      const dA = a.release_date || a.first_air_date || '9999-12-31';
      const dB = b.release_date || b.first_air_date || '9999-12-31';
      if (dA !== dB) return dA.localeCompare(dB);
      return (b.popularity || 0) - (a.popularity || 0);
    });
  }

  function renderRadarAllZones(channel, dataObj) {
    const todayStr = todayLocalStr();

    let allMovies = dataObj.movies || [];
    let allSeries = (channel === 'cinema') ? [] : (dataObj.series || []);

    // Filtre Format global (Tous / Films / Séries)
    const showMovies = (currentRadarFormat === 'all' || currentRadarFormat === 'movie');
    const showSeries = (channel !== 'cinema') && (currentRadarFormat === 'all' || currentRadarFormat === 'tv');

    // Séparation stricte : déjà sortis / en salle (<= aujourd'hui) VS prochaines sorties (>= aujourd'hui)
    const filterOwnedIfNeeded = (arr, cardType) => {
      if (!radarHideOwned) return arr;
      return arr.filter(x => !isAlreadyOwnedOrWished(x.id, cardType).owned);
    };

    const recentMovies = showMovies ? filterOwnedIfNeeded(allMovies.filter(m => (m.release_date || '') <= todayStr), 'Film').reverse() : [];
    const recentSeries = showSeries ? filterOwnedIfNeeded(allSeries.filter(s => (s.first_air_date || '') <= todayStr), 'Série').reverse() : [];



    // 1. Rendu "En salle & Récemment sortis" (Page unique, aucune scrollbar interne)
    const recentTotalEl = document.getElementById('radar-recent-total-count');
    const recentMoviesBlock = document.getElementById('radar-recent-movies-block');
    const recentSeriesBlock = document.getElementById('radar-recent-series-block');
    const recentMoviesCount = document.getElementById('radar-recent-movies-count');
    const recentSeriesCount = document.getElementById('radar-recent-series-count');

    if (recentTotalEl) recentTotalEl.innerText = recentMovies.length + recentSeries.length;
    if (recentMoviesCount) recentMoviesCount.innerText = recentMovies.length;
    if (recentSeriesCount) recentSeriesCount.innerText = recentSeries.length;

    if (recentMoviesBlock) recentMoviesBlock.style.display = (showMovies && recentMovies.length > 0) ? 'block' : 'none';
    if (recentSeriesBlock) recentSeriesBlock.style.display = (showSeries && recentSeries.length > 0) ? 'block' : 'none';

    if (recentMovies.length > 0) renderRadarCardsGrid('radar-recent-movies-grid', recentMovies, false);
    if (recentSeries.length > 0) renderRadarCardsGrid('radar-recent-series-grid', recentSeries, false);

    // 2. Rendu du Calendrier Géant (Films ou Séries)
    renderGiantCalendar(dataObj);
  }

  function renderGiantCalendar(dataObj) {
    const grid = document.getElementById('radar-cal-grid');
    const monthLabel = document.getElementById('radar-cal-month-label');
    const pillsContainer = document.getElementById('radar-cal-month-pills');
    if (!grid || !monthLabel) return;

    const today = new Date();
    const todayStr = todayLocalStr(today);

    const showMovies = (currentRadarFormat === 'all' || currentRadarFormat === 'movie');
    const showSeries = (currentRadarChannel !== 'cinema') && (currentRadarFormat === 'all' || currentRadarFormat === 'tv');

    const combined = [
      ...(showMovies ? (dataObj.movies || []) : []),
      ...(showSeries ? (dataObj.series || []) : [])
    ];

    // Indexer toutes les sorties par date YYYY-MM-DD (et compter par mois)
    const byDate = {};
    const monthCounts = {};
    combined.forEach(item => {
      const d = item.release_date || item.first_air_date || '';
      if (!d) return;
      if (!byDate[d]) byDate[d] = [];
      byDate[d].push(item);
      const ym = d.slice(0, 7);
      monthCounts[ym] = (monthCounts[ym] || 0) + 1;
    });

    // Trier chaque journée par popularité décroissante pour afficher les 2 plus grosses affiches en priorité
    Object.keys(byDate).forEach(dk => {
      byDate[dk].sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
    });
    radarDayLookupMap = byDate;

    const monthNamesFull = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
    const monthNamesShort = ['Janv.', 'Févr.', 'Mars', 'Avr.', 'Mai', 'Juin', 'Juil.', 'Août', 'Sept.', 'Oct.', 'Nov.', 'Déc.'];
    monthLabel.innerText = `${monthNamesFull[radarCalMonth]} ${radarCalYear}`;

    // Pilules d'accès rapide sur les 3 mois (mois courant + 2 mois suivants)
    if (pillsContainer) {
      let pillsHtml = '';
      for (let offset = 0; offset < 3; offset++) {
        const dt = new Date(today.getFullYear(), today.getMonth() + offset, 1);
        const y = dt.getFullYear();
        const m = dt.getMonth();
        const ymKey = `${y}-${String(m + 1).padStart(2, '0')}`;
        const cnt = monthCounts[ymKey] || 0;
        const isActive = (y === radarCalYear && m === radarCalMonth);
        pillsHtml += `<button class="radar-chip-btn ${isActive ? 'active' : ''}" onclick="jumpRadarCalendarMonth(${y}, ${m})" style="padding:5px 11px; font-size:12px;">${monthNamesShort[m]} ${y} <span style="opacity:0.75;">(${cnt})</span></button>`;
      }
      pillsContainer.innerHTML = pillsHtml;
    }

    // Construire la grille mensuelle (Lundi = 0 ... Dimanche = 6)
    const firstDayOfMonth = new Date(radarCalYear, radarCalMonth, 1);
    const startPad = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(radarCalYear, radarCalMonth + 1, 0).getDate();

    let cellsHtml = '';
    for (let p = 0; p < startPad; p++) {
      cellsHtml += `<div class="radar-cal-cell is-empty-pad"></div>`;
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${radarCalYear}-${String(radarCalMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayItems = byDate[dateKey] || [];
      const isToday = (dateKey === todayStr);
      const isPast = (dateKey < todayStr);
      const hasItems = dayItems.length > 0;

      const clsList = ['radar-cal-cell'];
      if (hasItems) clsList.push('has-items');
      if (isToday) clsList.push('is-today');
      else if (isPast) clsList.push('is-past');

      let postersHtml = '';
      if (hasItems) {
        const visible = dayItems.slice(0, 2);
        const extraCount = dayItems.length - visible.length;
        const layoutCls = visible.length === 1 ? 'single-poster' : 'multi-poster';

        postersHtml = `<div class="radar-cal-posters ${layoutCls}">` +
          visible.map(item => {
            const isMovie = item.media_type === 'movie';
            const title = (item.title || item.name || 'Sans titre').replace(/"/g, '&quot;');
            const poster = `https://image.tmdb.org/t/p/w342${item.poster_path}`;
            const ctxEnc = encodeArg(item.defaultLocation || '');
            return `
              <div class="radar-cal-poster-card" style="background-image: url('${poster}');" title="${title}" onclick="openRadarIncubator(${item.id}, '${item.media_type}', '${dateKey}', '${ctxEnc}')">
                <span class="radar-cal-poster-type">${isMovie ? '🎬' : '📺'}</span>
                <div class="radar-cal-poster-title">${item.title || item.name}</div>
              </div>`;
          }).join('') +
        `</div>`;

        if (extraCount > 0) {
          postersHtml += `<button class="radar-cal-more-btn" onclick="openRadarDayModal('${dateKey}')">+${extraCount} autre${extraCount > 1 ? 's' : ''}</button>`;
        }
      }

      cellsHtml += `
        <div class="${clsList.join(' ')}">
          <div class="radar-cal-day-top">
            <span class="radar-cal-day-num">${day}</span>
            ${isToday ? '<span class="radar-cal-today-tag">Aujourd\'hui</span>' : ''}
          </div>
          ${postersHtml}
        </div>`;
    }

    grid.innerHTML = cellsHtml;
  }

  async function loadRadarChannelReleases(channel, useCache) {
    const calGrid = document.getElementById('radar-cal-grid');
    if (!calGrid) return;

    if (useCache && radarMemoryCache.channels[channel]) {
      renderRadarAllZones(channel, radarMemoryCache.channels[channel]);
      return;
    }

    calGrid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:var(--neon-blue); padding:30px;">📡 Scan des sorties sur 2+ mois...</div>`;

    // Fenêtre complète : 21 jours passés (en salle / à rattraper) jusqu'à +80 jours (2,5+ mois à venir)
    const pastWindow = new Date(Date.now() - 1000 * 60 * 60 * 24 * 21).toISOString().split('T')[0];
    const futureWindow = new Date(Date.now() + 1000 * 60 * 60 * 24 * 80).toISOString().split('T')[0];

    const NETWORK_MAP = {
      '1899': '49|3186', // HBO & HBO Max / Max
      '8': '213',        // Netflix
      '337': '2739',     // Disney+
      '119': '1024',     // Prime Video
      '350': '2552',     // Apple TV+
      '381': '285'       // Canal+
    };
    const PROV_NAMES = {
      '1899': 'Max (HBO)',
      '8': 'Netflix',
      '337': 'Disney+',
      '119': 'Prime Video',
      '350': 'Apple TV+',
      '381': 'Canal+'
    };

    try {
      let moviesRaw = [];
      let seriesRaw = [];

      if (channel === 'all') {
        const [mFr1, mFr2, mFr3, mGlob1, tAll1, tAll2, tNet1] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&with_release_type=2|3&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&with_release_type=2|3&sort_by=popularity.desc&page=2`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&with_release_type=2|3&sort_by=popularity.desc&page=3`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&primary_release_date.gte=${pastWindow}&primary_release_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=2`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&with_networks=49|3186|213|2739|1024|2552|285&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json())
        ]);

        moviesRaw = [
          ...(mFr1.results || []),
          ...(mFr2.results || []),
          ...(mFr3.results || []),
          ...(mGlob1.results || [])
        ].map(x => ({ ...x, media_type: 'movie', defaultLocation: '🎟️ Cinéma / Streaming FR' }));

        seriesRaw = [
          ...(tNet1.results || []),
          ...(tAll1.results || []),
          ...(tAll2.results || [])
        ].map(x => ({ ...x, media_type: 'tv', defaultLocation: '📺 Streaming / TV' }));

      } else if (channel === 'cinema') {
        const [mFr1, mFr2, mFr3] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&with_release_type=2|3&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&with_release_type=2|3&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&sort_by=popularity.desc&page=2`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&with_release_type=2|3&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&sort_by=popularity.desc&page=3`).then(r => r.json())
        ]);
        moviesRaw = [...(mFr1.results || []), ...(mFr2.results || []), ...(mFr3.results || [])]
          .map(x => ({ ...x, media_type: 'movie', defaultLocation: '🎟️ En salle (FR)' }));

      } else if (channel === 'anime') {
        const [m1, t1, t2] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&region=FR&with_genres=16&with_original_language=ja&release_date.gte=${pastWindow}&release_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&with_genres=16&with_original_language=ja&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&with_genres=16&with_original_language=ja&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=2`).then(r => r.json())
        ]);
        moviesRaw = (m1.results || []).map(x => ({ ...x, media_type: 'movie', defaultLocation: '⛩️ Film Animé' }));
        seriesRaw = [...(t1.results || []), ...(t2.results || [])].map(x => ({ ...x, media_type: 'tv', defaultLocation: '⛩️ Série Animée' }));

      } else {
        const pLabel = PROV_NAMES[channel] || 'Streaming FR';
        const netIds = NETWORK_MAP[channel];
        const reqs = [
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&watch_region=FR&with_watch_providers=${channel}&primary_release_date.gte=${pastWindow}&primary_release_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/movie?api_key=${API_KEY}&language=fr-FR&watch_region=FR&with_watch_providers=${channel}&primary_release_date.gte=${pastWindow}&primary_release_date.lte=${futureWindow}&sort_by=popularity.desc&page=2`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&watch_region=FR&with_watch_providers=${channel}&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json()),
          fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&watch_region=FR&with_watch_providers=${channel}&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=2`).then(r => r.json())
        ];
        if (netIds) {
          reqs.push(
            fetch(`https://api.themoviedb.org/3/discover/tv?api_key=${API_KEY}&language=fr-FR&with_networks=${netIds}&first_air_date.gte=${pastWindow}&first_air_date.lte=${futureWindow}&sort_by=popularity.desc&page=1`).then(r => r.json())
          );
        }
        const resArr = await Promise.all(reqs);
        moviesRaw = [...(resArr[0].results || []), ...(resArr[1].results || [])]
          .map(x => ({ ...x, media_type: 'movie', defaultLocation: `📺 ${pLabel}` }));
        seriesRaw = [...(resArr[2].results || []), ...(resArr[3].results || []), ...((resArr[4] && resArr[4].results) || [])]
          .map(x => ({ ...x, media_type: 'tv', defaultLocation: `📺 ${pLabel}` }));
      }

      const movies = dedupeAndSortChrono(moviesRaw, pastWindow, futureWindow);
      const series = dedupeAndSortChrono(seriesRaw, pastWindow, futureWindow);

      const channelData = { movies, series };
      radarMemoryCache.channels[channel] = channelData;
      renderRadarAllZones(channel, channelData);
    } catch (e) {
      calGrid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:var(--danger); padding:20px;">Erreur lors du chargement des sorties.</div>`;
    }
  }

  // --- ZONE 2 (MILIEU) : SUITES DE TES SÉRIES & SAGAS PRÉFÉRÉES ---
  async function loadFavoriteSequelsTracker(useCache) {
    const container = document.getElementById('radar-sequels-tracker');
    if (!container) return;

    if (useCache && radarMemoryCache.sequelsItems) {
      renderSequelsTrackerHTML(radarMemoryCache.sequelsItems);
      return;
    }

    const taste = buildPersonalTasteProfile();
    const userSeries = myMovies.filter(m => m.type === 'Série' && m.tmdbId).slice(0, 10);

    if (userSeries.length === 0 && taste.activeUniverses.size === 0) {
      container.innerHTML = `<div style="color:#888; font-size:13px;">Ajoute des séries ou des films de saga dans ton classeur pour suivre leurs prochaines suites ici !</div>`;
      return;
    }

    container.innerHTML = `<div style="color:var(--neon-pink); font-size:13px;">🔎 Recherche des suites de tes séries et sagas...</div>`;

    try {
      const combinedSequels = [];
      const seenKeys = new Set();

      // A. Prochains épisodes / saisons de tes séries en cours
      const seriesResults = await Promise.all(userSeries.map(async s => {
        try {
          const r = await fetch(`https://api.themoviedb.org/3/tv/${s.tmdbId}?api_key=${API_KEY}&language=fr-FR`);
          const data = await r.json();
          if (data.next_episode_to_air || data.in_production || data.status === 'Returning Series') {
            return {
              kind: 'series',
              tmdbId: s.tmdbId,
              mediaType: 'tv',
              title: s.title,
              poster: s.poster,
              airDate: data.next_episode_to_air ? data.next_episode_to_air.air_date : '9999-12-31',
              subText: data.next_episode_to_air
                ? `Saison ${data.next_episode_to_air.season_number} • Épisode ${data.next_episode_to_air.episode_number}`
                : 'Nouvelle saison en production',
              hasExactDate: !!(data.next_episode_to_air && data.next_episode_to_air.air_date),
              alreadyOwned: true
            };
          }
          return null;
        } catch (e) { return null; }
      }));

      seriesResults.filter(Boolean).forEach(item => {
        const key = `tv_${item.tmdbId}`;
        if (!seenKeys.has(key)) {
          seenKeys.add(key);
          combinedSequels.push(item);
        }
      });

      // B. Suites de tes sagas préférées (films ou spin-offs à venir que tu n'as pas encore)
      const todayStr = todayLocalStr();
      const topUniverses = Array.from(taste.activeUniverses).slice(0, 4);

      await Promise.all(topUniverses.map(async uniName => {
        const conf = SUPER_UNIVERSES[uniName];
        if (!conf || !conf.ids) return;
        for (const cid of conf.ids.slice(0, 1)) {
          try {
            const cRes = await fetch(`https://api.themoviedb.org/3/collection/${cid}?api_key=${API_KEY}&language=fr-FR`);
            const cData = await cRes.json();
            (cData.parts || []).forEach(part => {
              const relDate = part.release_date || '';
              if (relDate >= todayStr && !isAlreadyOwnedOrWished(part.id, 'Film').owned) {
                const key = `movie_${part.id}`;
                if (!seenKeys.has(key)) {
                  seenKeys.add(key);
                  combinedSequels.push({
                    kind: 'saga',
                    tmdbId: part.id,
                    mediaType: 'movie',
                    title: part.title,
                    poster: part.poster_path ? `https://image.tmdb.org/t/p/w200${part.poster_path}` : 'https://via.placeholder.com/200x300/0a0a16/ffd700?text=Saga',
                    airDate: relDate,
                    subText: `Saga ${uniName}`,
                    hasExactDate: true,
                    alreadyOwned: false
                  });
                }
              }
            });
          } catch (e) {}
        }
      }));

      combinedSequels.sort((a, b) => a.airDate.localeCompare(b.airDate));

      radarMemoryCache.sequelsItems = combinedSequels;
      renderSequelsTrackerHTML(combinedSequels);

      const hasImminent = combinedSequels.some(u => u.hasExactDate && getCountdownBadge(u.airDate).diffDays <= 7 && getCountdownBadge(u.airDate).diffDays >= 0);
      const dot = document.getElementById('radar-alert-dot');
      if (dot) dot.classList.toggle('active', hasImminent);
    } catch (e) {
      container.innerHTML = `<div style="color:var(--danger); font-size:13px;">Erreur lors de la vérification des suites.</div>`;
    }
  }

  function renderSequelsTrackerHTML(list) {
    const container = document.getElementById('radar-sequels-tracker');
    if (!container) return;
    if (!list || list.length === 0) {
      container.innerHTML = `<div style="color:#888; font-size:13px;">Aucune nouvelle saison ou suite de saga programmée prochainement.</div>`;
      return;
    }

    container.innerHTML = list.map(s => {
      let badgeHtml = '';
      if (s.hasExactDate) {
        const cd = getCountdownBadge(s.airDate);
        badgeHtml = `<span style="background:rgba(var(--success-rgb),0.18); border:1px solid var(--success); color:var(--success); padding:2px 7px; border-radius:8px; font-size:10px; font-weight:bold;">${cd.text} • ${formatFrenchDate(s.airDate)}</span>`;
      } else {
        badgeHtml = `<span style="background:rgba(var(--gold-rgb),0.14); border:1px solid var(--gold); color:var(--gold); padding:2px 7px; border-radius:8px; font-size:10px; font-weight:bold;">🎬 En production</span>`;
      }

      const wishStatus = isAlreadyOwnedOrWished(s.tmdbId, s.mediaType === 'movie' ? 'Film' : 'Série');
      const wishBtn = (!s.alreadyOwned && !wishStatus.wished)
        ? `<button onclick="event.stopPropagation(); quickAddRadarToWishlist(${s.tmdbId}, '${s.mediaType}', '${encodeArg(s.subText)}', this)" style="margin-top:6px; background:rgba(var(--neon-pink-rgb),0.15); border:1px solid var(--neon-pink); color:var(--neon-pink); border-radius:8px; padding:3px 8px; font-size:10px; font-weight:bold; cursor:pointer;">🌟 + Wishlist</button>`
        : '';

      const safeAirDate = s.hasExactDate ? s.airDate : '';
      const safeSubEnc = encodeArg(s.subText || '');

      return `
        <div class="radar-series-card ${s.kind === 'saga' ? 'saga-item' : ''}" onclick="openRadarIncubator(${s.tmdbId}, '${s.mediaType}', '${safeAirDate}', '${safeSubEnc}')">
          <img src="${s.poster}" alt="">
          <div style="min-width:0; flex:1;">
            <div style="font-family:'Rajdhani'; font-weight:700; font-size:16px; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${s.title}</div>
            <div style="font-size:11px; color:rgba(255,255,255,0.7); margin:2px 0 5px 0;">${s.subText}</div>
            ${badgeHtml}
            <div>${wishBtn}</div>
          </div>
        </div>`;
    }).join('');
  }

  // --- ZONE 3 (BAS) : 3 FILMS / SÉRIES CONSEILLÉS POUR TOI ---
  async function loadThreeRecommendedItems(useCache) {
    const grid = document.getElementById('radar-foryou-grid');
    const summaryEl = document.getElementById('radar-taste-summary');
    if (!grid) return;

    const taste = buildPersonalTasteProfile();
    if (summaryEl) {
      summaryEl.innerText = taste.topGenres.length > 0
        ? `Tes genres : ${taste.topGenres.join(' • ')}`
        : 'Basé sur tes goûts';
    }

    if (useCache && radarMemoryCache.forYouItems) {
      renderRadarCardsGrid('radar-foryou-grid', radarMemoryCache.forYouItems, true);
      return;
    }

    if (taste.anchorItems.length === 0 && taste.topDirectors.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:#888; padding:20px;">Ajoute quelques cartes ou remplis ton Top 3 pour recevoir tes 3 conseils sur mesure !</div>`;
      return;
    }

    grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:var(--gold); padding:20px;">🎯 Sélection de 3 pépites selon tes goûts...</div>`;

    try {
      const candidateMap = new Map();

      // 1. Œuvres de tes réalisateurs favoris que tu n'as pas encore vues
      for (const dirName of taste.topDirectors) {
        try {
          const pRes = await fetch(`https://api.themoviedb.org/3/search/person?api_key=${API_KEY}&query=${encodeURIComponent(dirName)}&language=fr-FR`);
          const pData = await pRes.json();
          if (pData.results && pData.results[0]) {
            const cRes = await fetch(`https://api.themoviedb.org/3/person/${pData.results[0].id}/combined_credits?api_key=${API_KEY}&language=fr-FR`);
            const cData = await cRes.json();
            const dirWorks = (cData.crew || []).filter(c => (c.job === 'Director' || c.job === 'Creator') && c.poster_path);
            dirWorks.slice(0, 3).forEach(item => {
              const mType = item.media_type || (item.title ? 'movie' : 'tv');
              const cType = mType === 'movie' ? 'Film' : 'Série';
              const st = isAlreadyOwnedOrWished(item.id, cType);
              if (st.owned || st.wished) return;
              const key = `${mType}_${item.id}`;
              candidateMap.set(key, {
                ...item,
                media_type: mType,
                personalScore: 96,
                reason: `🎬 Réalisé par ${dirName}`
              });
            });
          }
        } catch (e) {}
      }

      // 2. Recommandations proches de ton Top 3 et de ta Hype Wishlist
      await Promise.all(taste.anchorItems.map(async anchor => {
        try {
          const recRes = await fetch(`https://api.themoviedb.org/3/${anchor.mediaType}/${anchor.tmdbId}/recommendations?api_key=${API_KEY}&language=fr-FR`);
          const recData = await recRes.json();
          (recData.results || []).slice(0, 5).forEach((item, idx) => {
            const mType = item.media_type || anchor.mediaType;
            const cType = mType === 'movie' ? 'Film' : 'Série';
            const st = isAlreadyOwnedOrWished(item.id, cType);
            if (st.owned || st.wished) return;

            const key = `${mType}_${item.id}`;
            const proximityScore = Math.max(70, Math.round(88 - idx * 3 + anchor.weight * 1.5));

            if (candidateMap.has(key)) {
              const existing = candidateMap.get(key);
              existing.personalScore = Math.min(99, existing.personalScore + 4);
            } else {
              candidateMap.set(key, {
                ...item,
                media_type: mType,
                personalScore: proximityScore,
                reason: anchor.reasonLabel
              });
            }
          });
        } catch (e) {}
      }));

      // On garde strictement les 3 meilleurs conseils
      const topThreePicks = Array.from(candidateMap.values())
        .sort((a, b) => b.personalScore - a.personalScore)
        .slice(0, 3);

      await Promise.all(topThreePicks.map(async item => {
        item.frProviders = await fetchWatchProvidersFR(item.media_type, item.id);
      }));

      radarMemoryCache.forYouItems = topThreePicks;
      renderRadarCardsGrid('radar-foryou-grid', topThreePicks, true);
    } catch (e) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:var(--danger); padding:20px;">Erreur lors de la sélection des conseils.</div>`;
    }
  }

  function renderRadarCardsGrid(containerId, items, isForYouMode) {
    const grid = document.getElementById(containerId);
    if (!grid) return;

    if (!items || items.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; color:#888; padding:20px;">Aucun élément à afficher pour le moment.</div>`;
      return;
    }

    grid.innerHTML = items.map(item => {
      const isMovie = item.media_type === 'movie';
      const cardType = isMovie ? 'Film' : 'Série';
      const title = item.title || item.name || 'Sans titre';
      const releaseDate = item.release_date || item.first_air_date || '';
      const poster = item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : 'https://via.placeholder.com/500x750/0a0a16/00f3ff?text=Affiche';
      const tmdbPublicScore = (item.vote_average && item.vote_average > 0) ? `★ ${item.vote_average.toFixed(1)}` : '';

      const status = isAlreadyOwnedOrWished(item.id, cardType);
      const badgeType = isMovie ? `<div class="media-badge badge-film">🎬 Film</div>` : `<div class="media-badge badge-serie">📺 Série</div>`;

      let topPillHtml = '';
      if (isForYouMode) {
        topPillHtml = `<div class="radar-countdown-pill pill-affinity">🎯 ${item.personalScore || 88}% Pour Toi</div>`;
      } else {
        const cd = getCountdownBadge(releaseDate);
        topPillHtml = `<div class="radar-countdown-pill ${cd.cls}">${cd.text}</div>`;
      }

      let whereHtml = '';
      if (item.frProviders && item.frProviders.length > 0) {
        whereHtml = item.frProviders.map(p => `<img src="${p.logo}" class="radar-prov-logo" title="Disponible sur ${p.name}" alt="${p.name}">`).join('') +
          `<span style="font-size:11px; color:rgba(255,255,255,0.75);">${item.frProviders[0].name}</span>`;
      } else {
        whereHtml = `<span class="radar-prov-text">${item.defaultLocation || '🎬 Salles / Streaming FR'}</span>`;
      }

      let btnHtml = '';
      if (status.owned) {
        btnHtml = `<button class="btn-radar-wish in-wish" disabled>✔ Déjà dans ta collection</button>`;
      } else if (status.wished) {
        btnHtml = `<button class="btn-radar-wish in-wish" disabled>🌟 Dans ta Wishlist</button>`;
      } else {
        const safeNote = encodeArg(releaseDate ? `Sortie le ${formatFrenchDate(releaseDate)}` : (item.reason || 'Conseillé sur le Radar'));
        btnHtml = `<button class="btn-radar-wish" onclick="event.stopPropagation(); quickAddRadarToWishlist(${item.id}, '${item.media_type}', '${safeNote}', this)">🌟 + Liste de Souhaits</button>`;
      }

      const safeContextEnc = encodeArg(item.reason || item.defaultLocation || '');

      return `
        <div class="radar-card" onclick="openRadarIncubator(${item.id}, '${item.media_type}', '${releaseDate}', '${safeContextEnc}')">
          <div class="radar-poster-box" style="background-image: url('${poster}');">
            ${topPillHtml}
            ${badgeType}
          </div>
          <div class="radar-card-body">
            <div>
              <h4 class="radar-card-title" title="${title.replace(/"/g, '&quot;')}">${title}</h4>
              <div style="font-size:11px; color:rgba(255,255,255,0.65); margin:3px 0 6px 0;">
                📅 ${formatFrenchDate(releaseDate)} ${tmdbPublicScore ? `• <span style="color:var(--gold);">${tmdbPublicScore}</span>` : ''}
              </div>
              ${item.reason ? `<div class="radar-reason-tag" style="margin-bottom:6px;">${item.reason}</div>` : ''}
              <div class="radar-providers-row">${whereHtml}</div>
            </div>
            <div style="margin-top:6px;">
              ${btnHtml}
            </div>
          </div>
        </div>`;
    }).join('');
  }

  window.quickAddRadarToWishlist = async function(tmdbId, mediaType, encodedNote, btnEl) {
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerText = '⏳ Ajout...';
    }
    await addWishItemFromTmdb(tmdbId, mediaType);
    const cardType = mediaType === 'movie' ? 'Film' : 'Série';
    const added = myWishlist.find(w => w.tmdbId === tmdbId && w.type === cardType);
    if (added && encodedNote) {
      added.note = decodeURIComponent(encodedNote);
      saveWishlistFast(false);
    }
    if (btnEl) {
      btnEl.classList.add('in-wish');
      btnEl.innerText = '🌟 Ajouté !';
    }
  };

  // =========================================================================
  // --- POPUP INCUBATEUR DE SORTIE (CARTE EN CHARGEMENT / PRÊTE + INFOS) ---
  // =========================================================================
  window.closeRadarIncubator = function() {
    const overlay = document.getElementById('radar-incubator-overlay');
    if (overlay) overlay.classList.remove('show');
    setTimeout(() => {
      const content = document.getElementById('radar-incubator-content');
      if (content) content.innerHTML = '';
    }, 220);
  };

  document.getElementById('radar-incubator-overlay').addEventListener('click', function(e) {
    if (e.target === this) closeRadarIncubator();
  });

  window.openRadarIncubator = async function(tmdbId, mediaType, overrideDate = '', encodedContext = '') {
    const overlay = document.getElementById('radar-incubator-overlay');
    const content = document.getElementById('radar-incubator-content');
    if (!overlay || !content) return;

    const contextLabel = encodedContext ? decodeURIComponent(encodedContext) : '';
    overlay.classList.add('show');
    content.innerHTML = `
      <div class="incubator-modal" style="text-align:center; padding:55px 25px;">
        <div style="font-size:36px; margin-bottom:10px; animation: pulse 1s infinite;">🧬</div>
        <div style="font-family:'Rajdhani'; font-size:22px; color:var(--neon-blue); text-transform:uppercase; letter-spacing:2px;">Initialisation de l'Incubateur...</div>
      </div>`;

    try {
      const [detailsRes, providers] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${API_KEY}&language=fr-FR&append_to_response=credits`).then(r => r.json()),
        fetchWatchProvidersFR(mediaType, tmdbId)
      ]);

      const isMovie = mediaType === 'movie';
      const cardType = isMovie ? 'Film' : 'Série';
      const title = isMovie ? (detailsRes.title || 'Sans titre') : (detailsRes.name || 'Sans titre');
      const poster = detailsRes.poster_path
        ? `https://image.tmdb.org/t/p/w500${detailsRes.poster_path}`
        : 'https://via.placeholder.com/500x750/0a0a16/00f3ff?text=Affiche';

      // Date effective : privilégie overrideDate (ex: date exacte du prochain épisode), sinon date TMDB
      const rawDate = overrideDate || (isMovie ? detailsRes.release_date : (detailsRes.next_episode_to_air?.air_date || detailsRes.first_air_date)) || '';
      const cd = getCountdownBadge(rawDate);
      const isReleased = rawDate ? (cd.diffDays <= 0) : false;

      // Calcul du niveau de charge de l'incubateur (100% si déjà sorti, sinon progression jusqu'au jour J sur 120 jours)
      let chargePct = 100;
      if (!isReleased) {
        if (rawDate && cd.diffDays < 999) {
          chargePct = Math.max(12, Math.min(96, Math.round(100 - (cd.diffDays / 120) * 88)));
        } else {
          chargePct = 35;
        }
      }

      // Réalisateur ou Créateur
      let creator = 'Non communiqué';
      if (isMovie && detailsRes.credits?.crew) {
        const dirs = detailsRes.credits.crew.filter(c => c.job === 'Director');
        if (dirs.length > 0) creator = dirs.map(d => d.name).slice(0, 2).join(', ');
      } else if (!isMovie) {
        if (detailsRes.created_by && detailsRes.created_by.length > 0) {
          creator = detailsRes.created_by.map(c => c.name).slice(0, 2).join(', ');
        }
      }

      const genresStr = (detailsRes.genres || []).map(g => g.name).slice(0, 3).join(' • ') || 'À préciser';
      let formatDetail = isMovie
        ? (detailsRes.runtime ? `${Math.floor(detailsRes.runtime / 60)}h${String(detailsRes.runtime % 60).padStart(2, '0')}` : 'Film')
        : `${detailsRes.number_of_seasons || 1} Saison(s) • ${detailsRes.number_of_episodes || '?'} ép.`;

      const tmdbRating = (detailsRes.vote_average && detailsRes.vote_average > 0) ? `★ ${detailsRes.vote_average.toFixed(1)} / 10` : 'En attente';
      const synopsis = detailsRes.overview || 'Le synopsis officiel sera bientôt dévoilé sur TMDB.';

      let whereHtml = '';
      if (providers && providers.length > 0) {
        whereHtml = providers.map(p => `<img src="${p.logo}" class="radar-prov-logo" title="${p.name}" alt="${p.name}">`).join('') +
          `<span style="font-size:12px; color:#fff; font-weight:600;">${providers.map(p => p.name).slice(0, 2).join(', ')}</span>`;
      } else {
        whereHtml = `<span class="radar-prov-text">${isMovie ? '🎟️ Salles de Cinéma / VOD FR' : '📺 Plateforme Streaming FR'}</span>`;
      }

      const status = isAlreadyOwnedOrWished(tmdbId, cardType);
      let actionBtnHtml = '';
      if (status.owned) {
        actionBtnHtml = `<button class="btn-radar-wish in-wish" style="width:auto; padding:10px 20px;" disabled>✔ Déjà dans ton Classeur</button>`;
      } else if (status.wished) {
        actionBtnHtml = `<button class="btn-radar-wish in-wish" style="width:auto; padding:10px 20px;" disabled>🌟 Déjà dans ta Liste de Souhaits</button>`;
      } else {
        const safeNote = encodeArg(rawDate ? `Sortie le ${formatFrenchDate(rawDate)}` : (contextLabel || 'Repéré sur le Radar'));
        actionBtnHtml = `<button class="btn-radar-wish" style="width:auto; padding:10px 22px;" onclick="quickAddRadarToWishlist(${tmdbId}, '${mediaType}', '${safeNote}', this)">🌟 + Ajouter à la Wishlist</button>`;
      }

      // Génération de 8 bulles d'énergie légères dans la capsule
      let bubblesHtml = '';
      for (let i = 0; i < 8; i++) {
        const size = 4 + (i % 3) * 3;
        const left = 8 + (i * 12) % 84;
        const dur = (3.2 + (i % 4) * 1.1).toFixed(1);
        const delay = (-i * 0.6).toFixed(1);
        bubblesHtml += `<span class="inc-bubble" style="width:${size}px; height:${size}px; left:${left}%; animation-duration:${dur}s; animation-delay:${delay}s;"></span>`;
      }

      const stateClass = isReleased ? 'released' : 'charging';
      const statusPillText = isReleased
        ? `⚡ Disponible • Sorti le ${formatFrenchDate(rawDate)}`
        : `🧬 En Incubation • ${cd.text}${rawDate ? ' (' + formatFrenchDate(rawDate) + ')' : ''}`;
      const chargeLabel = isReleased ? '⚡ PRÊTE À FORGER' : '🧬 CHARGEMENT';

      content.innerHTML = `
        <div class="incubator-modal state-${stateClass}">
          <div class="incubator-layout">
            <!-- COLONNE GAUCHE : INFOS UTILES & ÉPURÉES -->
            <div class="incubator-info-col">
              <div class="incubator-status-pill ${stateClass}">${statusPillText}</div>
              <h2 class="incubator-title">${title}</h2>
              ${contextLabel ? `<div class="radar-reason-tag" style="margin-bottom:10px;">${contextLabel}</div>` : ''}

              <div class="incubator-meta-grid">
                <div class="incubator-meta-chip">
                  <div class="incubator-meta-label">${isMovie ? '🎬 Réalisateur' : '📺 Créateur'}</div>
                  <div class="incubator-meta-val" title="${creator.replace(/"/g, '&quot;')}">${creator}</div>
                </div>
                <div class="incubator-meta-chip">
                  <div class="incubator-meta-label">⏱️ Format & Durée</div>
                  <div class="incubator-meta-val">${formatDetail}</div>
                </div>
                <div class="incubator-meta-chip">
                  <div class="incubator-meta-label">🎭 Genres</div>
                  <div class="incubator-meta-val" title="${genresStr}">${genresStr}</div>
                </div>
                <div class="incubator-meta-chip">
                  <div class="incubator-meta-label">⭐ Note TMDB</div>
                  <div class="incubator-meta-val" style="color:var(--gold);">${tmdbRating}</div>
                </div>
              </div>

              <div style="margin-bottom:14px;">
                <div class="incubator-meta-label" style="margin-bottom:6px;">📍 Où regarder en France</div>
                <div class="radar-providers-row">${whereHtml}</div>
              </div>

              <p class="incubator-synopsis">${synopsis}</p>

              <div class="incubator-actions">
                ${actionBtnHtml}
              </div>
            </div>

            <!-- COLONNE DROITE : LA CARTE DANS SON INCUBATEUR -->
            <div class="incubator-chamber-col">
              <div class="incubator-pod ${stateClass}">
                <div class="incubator-glass">
                  <div class="incubator-card-img" style="background-image: url('${poster}');"></div>
                  <div class="incubator-laser"></div>
                  <div class="incubator-bubbles">${bubblesHtml}</div>
                </div>
                <div class="incubator-charge-footer">
                  <div class="incubator-charge-header">
                    <span>${chargeLabel}</span>
                    <span>${chargePct}%</span>
                  </div>
                  <div class="incubator-charge-track">
                    <div class="incubator-charge-fill" style="width:${chargePct}%;"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>`;
    } catch (e) {
      content.innerHTML = `<div class="incubator-modal" style="text-align:center; padding:40px; color:var(--danger);">❌ Impossible de charger les détails depuis TMDB.</div>`;
    }
  };
