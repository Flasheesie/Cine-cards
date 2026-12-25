  // =========================================================================
  // --- SYSTÈME ULTRA-RÉACTIF & MINIMALISTE : LISTE DE SOUHAITS ---
  // =========================================================================
  let wishlistSearchTimeout = null;

  const HYPE_CONFIG = {
    3: { label: '🔥🔥🔥 Absolue', cls: 'hype-3' },
    2: { label: '🔥🔥 Moyenne', cls: 'hype-2' },
    1: { label: '🔥 Tranquille', cls: 'hype-1' }
  };

  function updateWishlistCounters() {
    const count = Array.isArray(myWishlist) ? myWishlist.length : 0;
    const topEl = document.getElementById('wishlist-top-counter');
    const modalEl = document.getElementById('wishlist-modal-count');
    if (topEl) topEl.innerText = count;
    if (modalEl) modalEl.innerText = count;
  }

  window.openWishlistModal = function() {
    rouletteHighlightedId = null;
    populateWishlistGenreFilter();
    renderWishlistGrid();
    document.getElementById('wishlist-overlay').classList.add('show');
  };

  window.closeWishlistModal = function() {
    document.getElementById('wishlist-overlay').classList.remove('show');
    const drop = document.getElementById('wishlist-tmdb-dropdown');
    if (drop) drop.classList.remove('active');
  };

  document.getElementById('wishlist-overlay').addEventListener('click', function(e) {
    if (e.target === this) closeWishlistModal();
  });

  window.onWishlistTmdbSearch = function(query) {
    const drop = document.getElementById('wishlist-tmdb-dropdown');
    if (!drop) return;
    const q = query.trim();
    if (q.length < 2) {
      drop.classList.remove('active');
      drop.innerHTML = '';
      return;
    }
    clearTimeout(wishlistSearchTimeout);
    wishlistSearchTimeout = setTimeout(() => fetchWishlistTmdbCandidates(q), 200);
  };

  async function fetchWishlistTmdbCandidates(query) {
    const drop = document.getElementById('wishlist-tmdb-dropdown');
    if (!drop) return;
    drop.innerHTML = `<div style="padding:12px; text-align:center; color:var(--neon-blue); font-family:'Rajdhani'; font-size:14px;">🔎 Scan TMDB en direct...</div>`;
    drop.classList.add('active');

    try {
      const [resTv, resMovie] = await Promise.all([
        fetch(`https://api.themoviedb.org/3/search/tv?api_key=${API_KEY}&query=${encodeURIComponent(query)}&language=fr-FR`).then(r => r.json()),
        fetch(`https://api.themoviedb.org/3/search/movie?api_key=${API_KEY}&query=${encodeURIComponent(query)}&language=fr-FR`).then(r => r.json())
      ]);
      const tvList = (resTv.results || []).map(r => ({ ...r, media_type: 'tv' }));
      const movieList = (resMovie.results || []).map(r => ({ ...r, media_type: 'movie' }));
      const combined = [...tvList, ...movieList]
        .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
        .slice(0, 8);

      if (combined.length === 0) {
        drop.innerHTML = `<div style="padding:12px; text-align:center; color:#888; font-size:12px;">Aucun résultat sur TMDB.</div>`;
        return;
      }

      drop.innerHTML = combined.map(item => {
        const title = item.title || item.name || 'Sans titre';
        const year = (item.release_date || item.first_air_date || 'N/A').split('-')[0];
        const poster = item.poster_path ? `https://image.tmdb.org/t/p/w92${item.poster_path}` : 'https://via.placeholder.com/92x138/0a0a16/00f3ff?text=?';
        const isMovie = item.media_type === 'movie';
        const badgeStyle = isMovie ? 'background:rgba(var(--neon-blue-rgb),0.15); color:var(--neon-blue); border:1px solid var(--neon-blue);' : 'background:rgba(var(--neon-pink-rgb),0.15); color:var(--neon-pink); border:1px solid var(--neon-pink);';
        const badgeLabel = isMovie ? '🎬 Film' : '📺 Série';
        const rating = (item.vote_average || 0).toFixed(1);

        return `
          <div class="tmdb-live-item" onclick="addWishItemFromTmdb(${item.id}, '${item.media_type}')">
            <img src="${poster}" alt="">
            <div class="tmdb-live-info">
              <div class="tmdb-live-title">${title}</div>
              <div class="tmdb-live-meta">
                <span class="tmdb-live-badge" style="${badgeStyle}">${badgeLabel}</span>
                <span>📅 ${year}</span>
                <span style="color:var(--gold);">★ ${rating}</span>
              </div>
            </div>
            <span style="color:var(--success); font-family:'Rajdhani'; font-weight:bold; font-size:12px;">+ AJOUTER</span>
          </div>`;
      }).join('');
    } catch (e) {
      drop.innerHTML = `<div style="padding:12px; text-align:center; color:var(--danger); font-size:12px;">Erreur réseau TMDB.</div>`;
    }
  }

  document.addEventListener('click', function(e) {
    const box = document.getElementById('wishlist-quick-add-box');
    const drop = document.getElementById('wishlist-tmdb-dropdown');
    if (box && drop && !box.contains(e.target)) {
      drop.classList.remove('active');
    }
  });

  window.addWishItemFromTmdb = async function(tmdbId, mediaType) {
    const drop = document.getElementById('wishlist-tmdb-dropdown');
    const input = document.getElementById('wishlist-tmdb-input');
    if (drop) drop.classList.remove('active');

    const cardType = mediaType === 'movie' ? 'Film' : 'Série';
    const existsInWish = myWishlist.some(w => w.tmdbId === tmdbId && w.type === cardType);
    if (existsInWish) {
      alert("⚠️ Cette œuvre est déjà dans ta Liste de Souhaits !");
      return;
    }

    if (input) {
      input.value = "";
      input.placeholder = "⏳ Récupération des détails TMDB...";
    }

    try {
      const res = await fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${API_KEY}&language=fr-FR&append_to_response=credits`);
      const data = await res.json();

      const title = mediaType === 'movie' ? data.title : data.name;
      const year = ((mediaType === 'movie' ? data.release_date : data.first_air_date) || 'N/A').split('-')[0];
      const rating = parseFloat((data.vote_average || 0).toFixed(1));
      let rarity = "commune";
      if (rating >= 8.0) rarity = "legendaire";
      else if (rating >= 7.0) rarity = "epique";
      else if (rating >= 6.0) rarity = "rare";

      let director = "Inconnu";
      let durationMinutes = 0;
      let durationLabel = "Durée inconnue";

      if (mediaType === 'movie') {
        const dirs = (data.credits && data.credits.crew) ? data.credits.crew.filter(c => c.job === 'Director') : [];
        if (dirs.length > 0) director = dirs.map(d => d.name).join(', ');
        durationMinutes = data.runtime || 0;
        durationLabel = durationMinutes > 0 ? `${Math.floor(durationMinutes / 60)}h${String(durationMinutes % 60).padStart(2, '0')}` : "Film";
      } else {
        if (data.created_by && data.created_by.length > 0) {
          director = data.created_by.map(c => c.name).join(', ');
        } else if (data.credits && data.credits.crew) {
          const animeCreators = data.credits.crew.filter(x => x.job === 'Original Story' || x.job === 'Comic Book' || x.job === 'Series Director' || x.job === 'Director');
          if (animeCreators.length > 0) director = animeCreators.map(c => c.name).join(', ');
        }
        const validSeasons = (data.seasons || []).filter(s => s.season_number > 0);
        const totalEps = validSeasons.reduce((acc, s) => acc + (s.episode_count || 0), 0);
        let epLen = 45;
        if (data.episode_run_time && data.episode_run_time.length > 0) epLen = data.episode_run_time[0];
        else if (data.last_episode_to_air && data.last_episode_to_air.runtime) epLen = data.last_episode_to_air.runtime;
        durationMinutes = totalEps > 0 ? totalEps * epLen : epLen;
        durationLabel = validSeasons.length > 0 ? `${validSeasons.length} S • ${totalEps} ép.` : "Série";
      }

      const genres = (data.genres || []).map(g => g.name);
      const newWish = {
        uid: `${mediaType}_${tmdbId}_${Date.now()}`,
        tmdbId: tmdbId,
        mediaType: mediaType,
        type: cardType,
        title: title,
        year: year,
        director: director,
        genres: genres,
        genreStr: genres.join(' / ') || 'Non classé',
        rating: rating,
        rarity: rarity,
        durationMinutes: durationMinutes,
        durationLabel: durationLabel,
        poster: data.poster_path ? `https://image.tmdb.org/t/p/w500${data.poster_path}` : 'https://via.placeholder.com/500x750/0a0a16/00f3ff?text=Image+Manquante',
        hype: 2,
        note: "",
        addedAt: Date.now()
      };

      myWishlist.unshift(newWish);
      populateWishlistGenreFilter();
      saveWishlistFast(true);
    } catch (e) {
      alert("❌ Impossible d'ajouter cette œuvre depuis TMDB.");
    } finally {
      if (input) input.placeholder = "➕ Ajouter un film, série ou animé...";
    }
  };

  window.cycleWishHype = function(uid, badgeEl) {
    const item = myWishlist.find(w => w.uid === uid);
    if (!item) return;

    const nextHype = item.hype === 3 ? 2 : (item.hype === 2 ? 1 : 3);
    item.hype = nextHype;

    const targetBadge = badgeEl || document.getElementById(`hype-badge-${uid}`);
    if (targetBadge) {
      const cfg = HYPE_CONFIG[nextHype];
      targetBadge.className = `hype-badge-btn ${cfg.cls}`;
      targetBadge.textContent = cfg.label;
    }

    localStorage.setItem('thomasWishlist_v74', JSON.stringify(myWishlist));
    scheduleCloudSync();

    const hypeF = document.getElementById('wish-filter-hype')?.value || 'all';
    const sortMode = document.getElementById('wish-sort-mode')?.value || 'hype-desc';
    if (hypeF !== 'all' || sortMode.startsWith('hype-')) {
      if (wishlistRenderTimeout) clearTimeout(wishlistRenderTimeout);
      wishlistRenderTimeout = setTimeout(() => {
        renderWishlistGrid();
      }, 320);
    }
  };

  window.updateWishNote = function(uid, val) {
    const item = myWishlist.find(w => w.uid === uid);
    if (!item) return;
    item.note = val;
    localStorage.setItem('thomasWishlist_v74', JSON.stringify(myWishlist));
    scheduleCloudSync();
  };

  window.deleteWishItem = function(uid) {
    myWishlist = myWishlist.filter(w => w.uid !== uid);
    if (rouletteHighlightedId === uid) rouletteHighlightedId = null;
    const cardEl = document.getElementById(`wish-card-${uid}`);
    if (cardEl) cardEl.remove();
    populateWishlistGenreFilter();
    saveWishlistFast(myWishlist.length === 0);
  };

  window.forgeWishItem = function(uid) {
    const item = myWishlist.find(w => w.uid === uid);
    if (!item) return;

    closeWishlistModal();
    switchTab('gestion');

    const titleInput = document.getElementById('m-title');
    const yearInput = document.getElementById('m-year');
    const dirInput = document.getElementById('m-director');
    const banner = document.getElementById('selected-tmdb-banner');
    const bannerText = document.getElementById('selected-tmdb-text');

    if (titleInput) titleInput.value = item.title;
    if (yearInput && item.year !== 'N/A') yearInput.value = item.year;
    if (dirInput && item.director !== 'Inconnu') dirInput.value = item.director;

    selectedTmdbTarget = {
      id: item.tmdbId,
      media_type: item.mediaType || (item.type === 'Film' ? 'movie' : 'tv'),
      fromWishlist: true
    };

    if (banner && bannerText) {
      bannerText.innerText = `🌟 Prêt à forger depuis la Wishlist : ${item.title} (${item.year}) - ${item.director}`;
      banner.classList.add('active');
    }

    const dateInput = document.getElementById('m-unlock');
    if (dateInput && appSettings.dateMode !== 'auto') {
      dateInput.focus();
    } else {
      const submitBtn = document.getElementById('main-submit-btn');
      if (submitBtn) submitBtn.focus();
    }
  };

  function populateWishlistGenreFilter() {
    const select = document.getElementById('wish-filter-genre');
    if (!select) return;
    const currentVal = select.value;
    const genreSet = new Set();
    myWishlist.forEach(w => {
      if (Array.isArray(w.genres)) w.genres.forEach(g => genreSet.add(g));
    });
    const sortedGenres = Array.from(genreSet).sort((a, b) => a.localeCompare(b));
    select.innerHTML = `<option value="all">🎭 Genre : Tous</option>` +
      sortedGenres.map(g => `<option value="${g}">${g}</option>`).join('');
    if (sortedGenres.includes(currentVal)) select.value = currentVal;
  }

  window.debouncedWishlistFilter = function() {
    clearTimeout(wishlistFilterTimer);
    wishlistFilterTimer = setTimeout(() => renderWishlistGrid(), 110);
  };

  function getFilteredAndSortedWishlist() {
    const textQ = normalize(document.getElementById('wish-filter-text')?.value || '');
    const typeF = document.getElementById('wish-filter-type')?.value || 'all';
    const genreF = document.getElementById('wish-filter-genre')?.value || 'all';
    const hypeF = document.getElementById('wish-filter-hype')?.value || 'all';
    const sortMode = document.getElementById('wish-sort-mode')?.value || 'hype-desc';

    let list = myWishlist.filter(w => {
      if (typeF !== 'all' && w.type !== typeF) return false;
      if (genreF !== 'all' && (!Array.isArray(w.genres) || !w.genres.includes(genreF))) return false;
      if (hypeF !== 'all' && String(w.hype || 2) !== hypeF) return false;
      if (textQ) {
        const hay = normalize(`${w.title} ${w.director} ${w.note || ''} ${w.genreStr || ''}`);
        if (!hay.includes(textQ)) return false;
      }
      return true;
    });

    switch (sortMode) {
      case 'hype-desc':
        list.sort((a, b) => (b.hype || 2) - (a.hype || 2) || (b.addedAt || 0) - (a.addedAt || 0));
        break;
      case 'hype-asc':
        list.sort((a, b) => (a.hype || 2) - (b.hype || 2) || (b.addedAt || 0) - (a.addedAt || 0));
        break;
      case 'genre-asc':
        list.sort((a, b) => (a.genreStr || 'ZZZ').localeCompare(b.genreStr || 'ZZZ') || (b.hype || 2) - (a.hype || 2));
        break;
      case 'type-asc':
        list.sort((a, b) => (a.type || '').localeCompare(b.type || '') || (b.hype || 2) - (a.hype || 2));
        break;
    }

    return list;
  }

  window.resetWishlistFilters = function() {
    document.getElementById('wish-filter-text').value = '';
    document.getElementById('wish-filter-type').value = 'all';
    document.getElementById('wish-filter-genre').value = 'all';
    document.getElementById('wish-filter-hype').value = 'all';
    document.getElementById('wish-sort-mode').value = 'hype-desc';
    rouletteHighlightedId = null;
    renderWishlistGrid();
  };

  window.spinWishlistRoulette = function() {
    const filtered = getFilteredAndSortedWishlist();
    if (filtered.length === 0) {
      alert("⚠️ Aucune œuvre ne correspond aux filtres actifs pour le tirage au sort !");
      return;
    }
    const chosen = filtered[Math.floor(Math.random() * filtered.length)];
    rouletteHighlightedId = chosen.uid;
    renderWishlistGrid();
    setTimeout(() => {
      const cardEl = document.getElementById(`wish-card-${chosen.uid}`);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 60);
  };

  function renderWishlistGrid() {
    const grid = document.getElementById('wishlist-grid');
    if (!grid) return;

    const list = getFilteredAndSortedWishlist();
    if (list.length === 0) {
      grid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; color: rgba(255,255,255,0.5); font-family: 'Rajdhani'; font-size: 20px;">
        ${myWishlist.length === 0 ? "Ta Liste de Souhaits est vide ! Utilise la barre de recherche TMDB en haut à droite pour ajouter ta première envie." : "Aucune œuvre ne correspond à tes filtres actuels."}
      </div>`;
      return;
    }

    const rarityLabel = {
      legendaire: '<span style="color:var(--gold);">💎 Légendaire</span>',
      epique: '<span style="color:var(--neon-pink);">💜 Épique</span>',
      rare: '<span style="color:var(--neon-blue);">💠 Rare</span>',
      commune: '<span style="color:#aaa;">⚪ Commune</span>'
    };

    grid.innerHTML = list.map(w => {
      const h = HYPE_CONFIG[w.hype || 2] || HYPE_CONFIG[2];
      const isWinner = rouletteHighlightedId === w.uid ? 'roulette-winner' : '';
      const typePill = w.type === 'Série'
        ? `<span style="color:var(--neon-pink); font-weight:bold;">📺 Série</span>`
        : `<span style="color:var(--neon-blue); font-weight:bold;">🎬 Film</span>`;

      return `
        <div id="wish-card-${w.uid}" class="wish-card ${isWinner}">
          <div class="wish-card-top">
            <img src="${w.poster}" class="wish-poster" alt="" loading="lazy">
            <div class="wish-info">
              <div>
                <h4 class="wish-title" title="${(w.title || '').replace(/"/g, '&quot;')}">${w.title}</h4>
                <div class="wish-meta">
                  ${typePill} • ${w.year} • <span style="color:var(--gold); font-weight:bold;">★ ${w.rating}</span><br>
                  🎬 ${w.director}<br>
                  ⏱️ ${w.durationLabel} • ${rarityLabel[w.rarity] || ''}
                </div>
              </div>
              <div id="hype-badge-${w.uid}" class="hype-badge-btn ${h.cls}" onclick="cycleWishHype('${w.uid}', this)" title="Cliquer pour changer la priorité">
                ${h.label}
              </div>
            </div>
          </div>
          <div style="padding: 0 12px 6px 12px; font-size: 10px; color: rgba(255,255,255,0.5); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            🎭 ${w.genreStr}
          </div>
          <div class="wish-note-box">
            <textarea class="wish-note-input" placeholder="📝 Note perso (conseillé par, plateforme...)" oninput="updateWishNote('${w.uid}', this.value)">${w.note || ''}</textarea>
          </div>
          <div class="wish-actions">
            <button class="btn-forge-wish" onclick="forgeWishItem('${w.uid}')">✔ Vu ! Forger</button>
            <button class="btn-del-wish" onclick="deleteWishItem('${w.uid}')" title="Retirer de la liste">🗑️</button>
          </div>
        </div>`;
    }).join('');
  }

