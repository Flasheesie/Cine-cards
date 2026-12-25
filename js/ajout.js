  async function syncCollection() {
    const btn = document.getElementById('sync-btn');
    const status = document.getElementById('sync-status');
    btn.style.display = 'none';
    status.style.display = 'block';

    for (let i = 0; i < myMovies.length; i++) {
      let movie = myMovies[i];
      status.innerText = `Synchronisation (${i + 1}/${myMovies.length}) : ${movie.title} (${movie.year || 'N/A'})...`;
      try {
        let bestResult = null;
        if (movie.tmdbId) {
          bestResult = { id: movie.tmdbId, media_type: movie.type === 'Film' ? 'movie' : 'tv' };
        } else {
          const searchRes = await fetch(`https://api.themoviedb.org/3/search/multi?api_key=${API_KEY}&query=${encodeURIComponent(movie.title)}&language=fr-FR`);
          const searchData = await searchRes.json();
          const cleanTitleNorm = normalize(movie.title);
          const targetMediaType = movie.type === 'Film' ? 'movie' : 'tv';
          
          bestResult = searchData.results.find(r => r.media_type === targetMediaType && (r.poster_path && movie.poster && movie.poster.includes(r.poster_path)))
            || searchData.results.find(r => r.media_type === targetMediaType && normalize(r.title || r.name) === cleanTitleNorm && (r.release_date || r.first_air_date || '').startsWith(movie.year))
            || searchData.results.find(r => r.media_type === targetMediaType && normalize(r.title || r.name) === cleanTitleNorm);
        }

        if (bestResult) {
          const mediaType = bestResult.media_type;
          const detailsRes = await fetch(`https://api.themoviedb.org/3/${mediaType}/${bestResult.id}?api_key=${API_KEY}&language=fr-FR&append_to_response=credits,external_ids,keywords`);
          const itemData = await detailsRes.json();

          movie.tmdbId = itemData.id;

          let directorId = null;
          if (mediaType === 'movie') {
            const dirObjs = itemData.credits.crew.filter(c => c.job === 'Director');
            if (dirObjs.length > 0) { movie.director = dirObjs.map(d => d.name).join(', '); directorId = dirObjs[0].id; }
          } else {
            if (itemData.created_by && itemData.created_by.length > 0) { movie.director = itemData.created_by.map(c => c.name).join(', '); directorId = itemData.created_by[0].id; }
            else if (itemData.credits && itemData.credits.crew) {
              const animeCreators = itemData.credits.crew.filter(x => x.job === 'Original Story' || x.job === 'Comic Book' || x.job === 'Series Director' || x.job === 'Director');
              if (animeCreators.length > 0) { movie.director = animeCreators.map(c => c.name).join(', '); directorId = animeCreators[0].id; }
            }
          }

          if (directorId) {
            const dirRes = await fetch(`https://api.themoviedb.org/3/person/${directorId}/combined_credits?api_key=${API_KEY}&language=fr-FR`);
            const dirData = await dirRes.json();
            if (dirData.crew) {
              const directedList = dirData.crew.filter(c => c.job === 'Director' || c.job === 'Creator' || c.job === 'Series Director');
              const uniqueSet = new Set(); directedList.forEach(x => uniqueSet.add(x.id));
              movie.directorTotal = Math.max(uniqueSet.size, 1);
            }
          }

          if (itemData.belongs_to_collection) {
            const collId = itemData.belongs_to_collection.id;
            const collRes = await fetch(`https://api.themoviedb.org/3/collection/${collId}?api_key=${API_KEY}&language=fr-FR`);
            const collData = await collRes.json();
            if (collData.parts) movie.universeTotal = collData.parts.length;
          }

          const wikidataId = itemData.external_ids ? itemData.external_ids.wikidata_id : null;
          const imdbId = itemData.external_ids ? itemData.external_ids.imdb_id : itemData.imdb_id;
          let awards = [];

          if (wikidataId) {
            const sparqlQuery = `SELECT DISTINCT ?awardLabel (YEAR(?date) as ?year) WHERE { wd:${wikidataId} p:P166 ?statement . ?statement ps:P166 ?award . OPTIONAL { ?statement pq:P585 ?date . } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr". } } LIMIT 3`;
            const wikiRes = await fetch(`https://query.wikidata.org/sparql?query=${encodeURIComponent(sparqlQuery)}&format=json`, { headers: { 'Accept': 'application/sparql-results+json' } });
            const wikiData = await wikiRes.json();
            if (wikiData.results && wikiData.results.bindings.length > 0) {
              const validAwards = wikiData.results.bindings.filter(b => b.awardLabel && !/^Q\d+$/.test(b.awardLabel.value)).map(b => { let name = b.awardLabel.value.charAt(0).toUpperCase() + b.awardLabel.value.slice(1); return `${name} (${b.year ? b.year.value : movie.year})`; });
              if (validAwards.length > 0) awards = validAwards;
            }
          }

          if (awards.length === 0 && imdbId) {
            const omdbRes = await fetch(`https://www.omdbapi.com/?i=${imdbId}&apikey=${OMDB_KEY}`);
            const omdbData = await omdbRes.json();
            if (omdbData.Awards && omdbData.Awards !== "N/A" && omdbData.Awards.includes("Won")) {
              let wonText = omdbData.Awards.split('.')[0]; 
              if (wonText.includes("Won")) awards = [`${wonText} (${movie.year})`];
            }
          }
          if (awards.length > 0) movie.awards = awards;
          
          if (mediaType === 'movie') { movie.runtime = itemData.runtime || 0; } else {
            const validSeasons = (itemData.seasons || []).filter(s => s.season_number > 0);
            movie.seasonsData = validSeasons.map(s => ({ s: s.season_number, e: s.episode_count }));
            let epLength = 45; 
            if (itemData.episode_run_time && itemData.episode_run_time.length > 0) epLength = itemData.episode_run_time[0];
            else if (itemData.last_episode_to_air && itemData.last_episode_to_air.runtime) epLength = itemData.last_episode_to_air.runtime;
            movie.episodeRuntime = epLength;

            if (!movie.watchedEpisodes || movie.needsFullWatch) {
               movie.watchedEpisodes = {};
               movie.seasonsData.forEach(season => { movie.watchedEpisodes[season.s] = Array.from({length: season.e}, (_, idx) => idx + 1); });
               delete movie.needsFullWatch;
            }
          }
          movie.synopsis = itemData.overview || "Synopsis non disponible.";
          if (mediaType === 'movie' && itemData.keywords && Array.isArray(itemData.keywords.keywords)) {
            movie.tmdbKeywords = itemData.keywords.keywords.map(k => ({ id: k.id, name: k.name }));
          }
        }
      } catch(e) { console.error("Erreur sync pour " + movie.title, e); }
      await new Promise(r => setTimeout(r, 300));
    }
    saveData();
    status.innerText = "✅ Synchronisation terminée avec succès !";
    setTimeout(() => { status.style.display = 'none'; btn.style.display = 'inline-block'; }, 3000);
  }

  // --- RECHERCHE ULTRA-PRÉCISE (LIVE PREVIEW) & AJOUT (TMDB) OPTIMISÉE ANIMES & HOMONYMES ---
  let liveSearchTimeout = null;
  let selectedTmdbTarget = null;

  window.clearSelectedTmdbTarget = function() {
    selectedTmdbTarget = null;
    const banner = document.getElementById('selected-tmdb-banner');
    if (banner) banner.classList.remove('active');
  };

  window.selectTmdbLiveItem = function(id, mediaType, encodedTitle, year, director) {
    const decodedTitle = decodeURIComponent(encodedTitle);
    selectedTmdbTarget = { id, media_type: mediaType };
    document.getElementById('m-title').value = decodedTitle;
    if (year && year !== 'N/A') document.getElementById('m-year').value = year;
    if (director && director !== 'Inconnu') document.getElementById('m-director').value = director;

    const banner = document.getElementById('selected-tmdb-banner');
    const bannerText = document.getElementById('selected-tmdb-text');
    if (banner && bannerText) {
      bannerText.innerText = `🎯 Cible verrouillée : ${decodedTitle} (${year}) - ${director}`;
      banner.classList.add('active');
    }
    document.getElementById('tmdb-live-results').classList.remove('active');
  };

  window.onPrecisionInput = function() {
    if (selectedTmdbTarget) clearSelectedTmdbTarget();
    if (!appSettings.precisionMode) return;

    const titleVal = document.getElementById('m-title').value.trim();
    const yearVal = document.getElementById('m-year').value.trim();
    const dirVal = document.getElementById('m-director').value.trim();
    const drop = document.getElementById('tmdb-live-results');

    if (titleVal.length < 2) {
      drop.classList.remove('active');
      drop.innerHTML = '';
      return;
    }

    clearTimeout(liveSearchTimeout);
    liveSearchTimeout = setTimeout(() => fetchLiveTmdbPreview(titleVal, yearVal, dirVal), 250);
  };

  async function fetchLiveTmdbPreview(titleQuery, yearFilter, dirFilter) {
    const drop = document.getElementById('tmdb-live-results');
    if (!drop) return;
    drop.innerHTML = `<div style="padding:12px; text-align:center; color:var(--neon-blue); font-family:'Rajdhani'; font-size:14px;">🔎 Scan TMDB en direct (Animes & Séries)...</div>`;
    drop.classList.add('active');

    let endpoint = appSettings.searchMode || 'multi';
    try {
      let candidates = [];

      if (endpoint === 'multi') {
        let urls = [
          `https://api.themoviedb.org/3/search/tv?api_key=${API_KEY}&query=${encodeURIComponent(titleQuery)}&language=fr-FR`,
          `https://api.themoviedb.org/3/search/movie?api_key=${API_KEY}&query=${encodeURIComponent(titleQuery)}&language=fr-FR`
        ];
        if (yearFilter && /^\d{4}$/.test(yearFilter)) {
          urls[0] += `&first_air_date_year=${yearFilter}`;
          urls[1] += `&primary_release_year=${yearFilter}`;
        }
        const [resTv, resMovie] = await Promise.all(urls.map(u => fetch(u).then(r => r.json())));
        const tvList = (resTv.results || []).map(r => ({ ...r, media_type: 'tv' }));
        const movieList = (resMovie.results || []).map(r => ({ ...r, media_type: 'movie' }));
        candidates = [...tvList, ...movieList].sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
      } else {
        let url = `https://api.themoviedb.org/3/search/${endpoint}?api_key=${API_KEY}&query=${encodeURIComponent(titleQuery)}&language=fr-FR`;
        if (yearFilter && /^\d{4}$/.test(yearFilter)) {
          if (endpoint === 'movie') url += `&primary_release_year=${yearFilter}`;
          else if (endpoint === 'tv') url += `&first_air_date_year=${yearFilter}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        candidates = (data.results || []).map(r => ({ ...r, media_type: endpoint }));
      }

      if (yearFilter && /^\d{4}$/.test(yearFilter)) {
        candidates = candidates.filter(r => (r.release_date || r.first_air_date || '').startsWith(yearFilter));
      }

      candidates = candidates.slice(0, 8);

      const enriched = await Promise.all(candidates.map(async (c) => {
        let dirName = "Inconnu";
        try {
          const detRes = await fetch(`https://api.themoviedb.org/3/${c.media_type}/${c.id}?api_key=${API_KEY}&language=fr-FR&append_to_response=credits`);
          const detData = await detRes.json();
          if (c.media_type === 'movie' && detData.credits && detData.credits.crew) {
            const dirs = detData.credits.crew.filter(x => x.job === 'Director');
            if (dirs.length > 0) dirName = dirs.map(d => d.name).join(', ');
          } else if (c.media_type === 'tv') {
            if (detData.created_by && detData.created_by.length > 0) {
              dirName = detData.created_by.map(d => d.name).join(', ');
            } else if (detData.credits && detData.credits.crew) {
              const animeCreators = detData.credits.crew.filter(x => x.job === 'Original Story' || x.job === 'Comic Book' || x.job === 'Series Director' || x.job === 'Director');
              if (animeCreators.length > 0) dirName = animeCreators.map(d => d.name).join(', ');
            }
          }
        } catch(e) {}
        return { ...c, directorName: dirName };
      }));

      let finalResults = enriched;
      if (dirFilter) {
        const cleanDir = normalize(dirFilter);
        finalResults = enriched.filter(c => normalize(c.directorName).includes(cleanDir));
      }

      if (finalResults.length === 0) {
        drop.innerHTML = `<div style="padding:12px; text-align:center; color:#888; font-size:12px;">Aucun résultat correspondant à ces critères précis.</div>`;
        return;
      }

      drop.innerHTML = finalResults.map(item => {
        const t = item.title || item.name || 'Sans titre';
        const y = (item.release_date || item.first_air_date || 'N/A').split('-')[0];
        const poster = item.poster_path ? `https://image.tmdb.org/t/p/w92${item.poster_path}` : 'https://via.placeholder.com/92x138/0a0a16/00f3ff?text=?';
        const isMovie = item.media_type === 'movie';
        const badgeStyle = isMovie ? 'background:rgba(var(--neon-blue-rgb),0.15); color:var(--neon-blue); border:1px solid var(--neon-blue);' : 'background:rgba(var(--neon-pink-rgb),0.15); color:var(--neon-pink); border:1px solid var(--neon-pink);';
        const badgeLabel = isMovie ? '🎬 Film' : '📺 Série';
        const encodedT = encodeURIComponent(t).replace(/'/g, "%27");
        const safeDir = (item.directorName || 'Inconnu').replace(/'/g, "\\'").replace(/"/g, '&quot;');

        return `
          <div class="tmdb-live-item" onclick="selectTmdbLiveItem(${item.id}, '${item.media_type}', '${encodedT}', '${y}', '${safeDir}')">
            <img src="${poster}" alt="">
            <div class="tmdb-live-info">
              <div class="tmdb-live-title">${t}</div>
              <div class="tmdb-live-meta">
                <span class="tmdb-live-badge" style="${badgeStyle}">${badgeLabel}</span>
                <span>📅 ${y}</span>
                <span style="color:var(--gold);">🎬 ${item.directorName}</span>
              </div>
            </div>
          </div>`;
      }).join('');
    } catch (e) {
      drop.innerHTML = `<div style="padding:12px; text-align:center; color:var(--danger); font-size:12px;">Erreur réseau TMDB.</div>`;
    }
  }

  document.addEventListener('click', function(e) {
    const box = document.getElementById('title-search-box');
    const drop = document.getElementById('tmdb-live-results');
    if (box && drop && !box.contains(e.target)) {
      drop.classList.remove('active');
    }
  });

  document.getElementById('movieForm').addEventListener('submit', async function(e) {
    e.preventDefault();
    let unlockDate = "";
    if (appSettings.dateMode === 'auto') { const d = new Date(); const monthMapAuto = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']; unlockDate = `${monthMapAuto[d.getMonth()]} ${d.getFullYear()}`; } 
    else { const rawUnlockDate = document.getElementById('m-unlock').value.trim(); if (!/^(janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)\s\d{4}$/i.test(rawUnlockDate)) { alert("⚠️ Format invalide (ex: Juillet 2026)."); return; } const parts = rawUnlockDate.split(/\s+/); const monthMap = { 'janvier': 'Janvier', 'février': 'Février', 'fevrier': 'Février', 'mars': 'Mars', 'avril': 'Avril', 'mai': 'Mai', 'juin': 'Juin', 'juillet': 'Juillet', 'août': 'Août', 'aout': 'Août', 'septembre': 'Septembre', 'octobre': 'Octobre', 'novembre': 'Novembre', 'décembre': 'Décembre', 'decembre': 'Décembre' }; unlockDate = `${monthMap[parts[0].toLowerCase()]} ${parts[1]}`; }

    let rawInput = document.getElementById('m-title').value.trim();
    let targetYear = null;
    let targetDirector = null;

    if (appSettings.precisionMode) {
      const yInput = document.getElementById('m-year').value.trim();
      const dInput = document.getElementById('m-director').value.trim();
      if (yInput && /^\d{4}$/.test(yInput)) targetYear = yInput;
      if (dInput) targetDirector = normalize(dInput);
    } else {
      const yearMatch = rawInput.match(/^(.+?)\s+\b(19\d{2}|20\d{2})\b$/);
      if (yearMatch) {
        rawInput = yearMatch[1].trim();
        targetYear = yearMatch[2];
      }
    }

    const cleanInputNorm = normalize(rawInput);
    const loadingUI = document.getElementById('loading-overlay'); const loadingDetails = document.getElementById('loading-details'); const submitBtn = document.getElementById('main-submit-btn');
    loadingUI.style.display = 'block'; submitBtn.style.display = 'none'; loadingDetails.innerText = "Recherche...";
    document.getElementById('tmdb-live-results').classList.remove('active');
    let endpoint = appSettings.searchMode || 'multi';

    try {
      let bestResult = null;

      if (selectedTmdbTarget && selectedTmdbTarget.id) {
        bestResult = { id: selectedTmdbTarget.id, media_type: selectedTmdbTarget.media_type };
      } else {
        let validResults = [];
        if (endpoint === 'multi') {
          let urls = [
            `https://api.themoviedb.org/3/search/tv?api_key=${API_KEY}&query=${encodeURIComponent(rawInput)}&language=fr-FR`,
            `https://api.themoviedb.org/3/search/movie?api_key=${API_KEY}&query=${encodeURIComponent(rawInput)}&language=fr-FR`
          ];
          if (targetYear) {
            urls[0] += `&first_air_date_year=${targetYear}`;
            urls[1] += `&primary_release_year=${targetYear}`;
          }
          const [resTv, resMovie] = await Promise.all(urls.map(u => fetch(u).then(r => r.json())));
          const tvList = (resTv.results || []).map(r => ({ ...r, media_type: 'tv' }));
          const movieList = (resMovie.results || []).map(r => ({ ...r, media_type: 'movie' }));
          validResults = [...tvList, ...movieList].sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
        } else {
          let searchUrl = `https://api.themoviedb.org/3/search/${endpoint}?api_key=${API_KEY}&query=${encodeURIComponent(rawInput)}&language=fr-FR`;
          if (targetYear) {
            if (endpoint === 'movie') searchUrl += `&primary_release_year=${targetYear}`;
            else if (endpoint === 'tv') searchUrl += `&first_air_date_year=${targetYear}`;
          }
          const searchRes = await fetch(searchUrl);
          const searchData = await searchRes.json();
          validResults = (searchData.results || []).map(r => ({ ...r, media_type: endpoint }));
        }

        if (targetYear) {
          const yearFiltered = validResults.filter(r => (r.release_date || r.first_air_date || '').startsWith(targetYear));
          if (yearFiltered.length > 0) validResults = yearFiltered;
        }

        const isCandidateAlreadyOwned = (cand) => {
          const candType = cand.media_type === 'movie' ? 'Film' : 'Série';
          const candYear = (cand.release_date || cand.first_air_date || 'N/A').split('-')[0];
          const candTitleNorm = normalize(cand.title || cand.name || '');
          const candPosterHash = cand.poster_path ? cand.poster_path.split('/').pop() : null;
          return myMovies.some(m => {
            if (m.type !== candType) return false;
            if (m.tmdbId && cand.id) return m.tmdbId === cand.id;
            if (candPosterHash && m.poster && m.poster.includes(candPosterHash)) return true;
            return normalize(m.title) === candTitleNorm && String(m.year || 'N/A') === String(candYear);
          });
        };

        if (targetDirector && validResults.length > 0) {
          loadingDetails.innerText = "Vérification de l'auteur / réalisateur sur TMDB...";
          const topCandidates = validResults.slice(0, 6);
          for (let cand of topCandidates) {
            try {
              const cRes = await fetch(`https://api.themoviedb.org/3/${cand.media_type}/${cand.id}?api_key=${API_KEY}&language=fr-FR&append_to_response=credits`);
              const cData = await cRes.json();
              let crewNames = [];
              if (cand.media_type === 'movie' && cData.credits && cData.credits.crew) {
                crewNames = cData.credits.crew.filter(c => c.job === 'Director').map(d => normalize(d.name));
              } else if (cand.media_type === 'tv') {
                if (cData.created_by) crewNames = cData.created_by.map(d => normalize(d.name));
                if (cData.credits && cData.credits.crew) {
                  const others = cData.credits.crew.filter(x => x.job === 'Original Story' || x.job === 'Comic Book' || x.job === 'Series Director' || x.job === 'Director').map(d => normalize(d.name));
                  crewNames = [...crewNames, ...others];
                }
              }
              if (crewNames.some(n => n.includes(targetDirector))) {
                bestResult = cand;
                break;
              }
            } catch (err) {}
          }
        }

        if (!bestResult) {
          const exactMatches = validResults.filter(r => normalize(r.title || r.name || '') === cleanInputNorm);
          if (exactMatches.length > 0) {
            bestResult = exactMatches.find(r => !isCandidateAlreadyOwned(r)) || exactMatches[0];
          } else {
            bestResult = validResults.find(r => !isCandidateAlreadyOwned(r)) || validResults[0];
          }
        }
      }

      if (!bestResult) { alert("Œuvre introuvable sur TMDB avec ces filtres précis."); throw new Error("Non trouvé"); }

      const mediaType = bestResult.media_type;
      const detailsRes = await fetch(`https://api.themoviedb.org/3/${mediaType}/${bestResult.id}?api_key=${API_KEY}&language=fr-FR&append_to_response=credits,external_ids,keywords`);
      const itemData = await detailsRes.json();

      let title = mediaType === 'movie' ? itemData.title : itemData.name;
      let cardType = mediaType === 'movie' ? 'Film' : 'Série';
      let year = "N/A";
      if (mediaType === 'movie' && itemData.release_date) year = itemData.release_date.split('-')[0];
      else if (mediaType === 'tv' && itemData.first_air_date) year = itemData.first_air_date.split('-')[0];

      const newPosterHash = itemData.poster_path ? itemData.poster_path.split('/').pop() : null;

      const isDuplicate = myMovies.some(m => {
        if (m.type !== cardType) return false;
        if (m.tmdbId && itemData.id) return m.tmdbId === itemData.id;
        if (newPosterHash && m.poster && m.poster.includes(newPosterHash)) return true;
        return normalize(m.title) === normalize(title) && String(m.year || 'N/A') === String(year);
      });

      if (isDuplicate) {
        alert(`⚠️ Cette version exacte de "${title}" (${cardType} - ${year}) est déjà dans ta collection !\n💡 Astuce : Pour ajouter un remake, un live-action ou un homonyme d'une autre date, précise son année (ex: "${title} 2023") ou utilise le mode Ultra-Précis dans ⚙️.`);
        loadingUI.style.display = 'none';
        submitBtn.style.display = 'block';
        return;
      }

      const rating = itemData.vote_average || 0; let rarity = "commune"; if (rating >= 8.0) rarity = "legendaire"; else if (rating >= 7.0) rarity = "epique"; else if (rating >= 6.0) rarity = "rare";

      let director = "Inconnu"; let directorId = null; let directorTotal = 0; let runtimeMinutes = 0; let seasonsData = []; let watchedEpisodes = {}; let episodeRuntime = 0;
      if (mediaType === 'movie') {
        const dirObjs = itemData.credits.crew.filter(c => c.job === 'Director');
        if (dirObjs.length > 0) { director = dirObjs.map(d => d.name).join(', '); directorId = dirObjs[0].id; }
        runtimeMinutes = itemData.runtime || 0; 
      } else {
        if (itemData.created_by && itemData.created_by.length > 0) { 
          director = itemData.created_by.map(c => c.name).join(', '); 
          directorId = itemData.created_by[0].id; 
        } else if (itemData.credits && itemData.credits.crew) {
          const animeCreators = itemData.credits.crew.filter(x => x.job === 'Original Story' || x.job === 'Comic Book' || x.job === 'Series Director' || x.job === 'Director');
          if (animeCreators.length > 0) {
            director = animeCreators.map(c => c.name).join(', ');
            directorId = animeCreators[0].id;
          }
        }
        const validSeasons = (itemData.seasons || []).filter(s => s.season_number > 0);
        seasonsData = validSeasons.map(s => ({ s: s.season_number, e: s.episode_count }));
        seasonsData.forEach(s => { watchedEpisodes[s.s] = Array.from({length: s.e}, (_, idx) => idx + 1); }); 
        let epLength = 45; if (itemData.episode_run_time && itemData.episode_run_time.length > 0) epLength = itemData.episode_run_time[0]; else if (itemData.last_episode_to_air && itemData.last_episode_to_air.runtime) epLength = itemData.last_episode_to_air.runtime;
        episodeRuntime = epLength;
      }

      if (directorId) { try { const dirCreditsRes = await fetch(`https://api.themoviedb.org/3/person/${directorId}/combined_credits?api_key=${API_KEY}&language=fr-FR`); const dirCreditsData = await dirCreditsRes.json(); if (dirCreditsData.crew) { const directedList = dirCreditsData.crew.filter(c => c.job === 'Director' || c.job === 'Creator' || c.job === 'Series Director'); const uniqueSet = new Set(); directedList.forEach(x => uniqueSet.add(x.id)); directorTotal = Math.max(uniqueSet.size, 1); } } catch(e) {} }

      let universe = ""; let universeTotal = 0;
      if (itemData.belongs_to_collection) { universe = itemData.belongs_to_collection.name; const collId = itemData.belongs_to_collection.id; try { const collRes = await fetch(`https://api.themoviedb.org/3/collection/${collId}?api_key=${API_KEY}&language=fr-FR`); const collData = await collRes.json(); if (collData.parts) universeTotal = collData.parts.length; } catch(e) {} }

      let awards = []; const wikidataId = itemData.external_ids ? itemData.external_ids.wikidata_id : null; const imdbId = itemData.external_ids ? itemData.external_ids.imdb_id : itemData.imdb_id;
      if (wikidataId) { try { const sparqlQuery = `SELECT DISTINCT ?awardLabel (YEAR(?date) as ?year) WHERE { wd:${wikidataId} p:P166 ?statement . ?statement ps:P166 ?award . OPTIONAL { ?statement pq:P585 ?date . } SERVICE wikibase:label { bd:serviceParam wikibase:language "en,fr". } } LIMIT 3`; const wikiRes = await fetch(`https://query.wikidata.org/sparql?query=${encodeURIComponent(sparqlQuery)}&format=json`, { headers: { 'Accept': 'application/sparql-results+json' } }); const wikiData = await wikiRes.json(); if (wikiData.results && wikiData.results.bindings.length > 0) { const validAwards = wikiData.results.bindings.filter(b => b.awardLabel && !/^Q\d+$/.test(b.awardLabel.value)).map(b => { let name = b.awardLabel.value.charAt(0).toUpperCase() + b.awardLabel.value.slice(1); return `${name} (${b.year ? b.year.value : year})`; }); if (validAwards.length > 0) awards = validAwards; } } catch(e) {} }
      if (awards.length === 0 && imdbId) { try { const omdbRes = await fetch(`https://www.omdbapi.com/?i=${imdbId}&apikey=${OMDB_KEY}`); const omdbData = await omdbRes.json(); if (omdbData.Awards && omdbData.Awards !== "N/A" && omdbData.Awards.includes("Won")) { let wonText = omdbData.Awards.split('.')[0]; if (wonText.includes("Won")) awards = [`${wonText} (${year})`]; } } catch(e) {} }

      const extractedKeywords = (mediaType === 'movie' && itemData.keywords && Array.isArray(itemData.keywords.keywords))
        ? itemData.keywords.keywords.map(k => ({ id: k.id, name: k.name }))
        : [];
      const newMovie = { tmdbId: itemData.id, title: title, type: cardType, director: director, directorTotal: directorTotal, universe: universe, universeTotal: universeTotal, genre: itemData.genres.map(g => g.name).join(' / '), rarity: rarity, rating: rating.toFixed(1), poster: itemData.poster_path ? `https://image.tmdb.org/t/p/w500${itemData.poster_path}` : 'https://via.placeholder.com/500x750/0a0a16/00f3ff?text=Image+Manquante', year: year, unlockDate: unlockDate, quote: itemData.tagline || "Une œuvre mémorable.", awards: awards, runtime: runtimeMinutes, synopsis: itemData.overview || "Synopsis non disponible.", userNote: "", seasonsData: seasonsData, watchedEpisodes: watchedEpisodes, episodeRuntime: episodeRuntime, tmdbKeywords: extractedKeywords };
      myWishlist = myWishlist.filter(w => !(w.tmdbId === newMovie.tmdbId && w.type === newMovie.type));
      myMovies.unshift(newMovie); recentlyAddedKey = getMovieUniqueKey(newMovie); this.reset(); clearSelectedTmdbTarget(); saveData();
      if (!appSettings.skipAnimation) { if (mediaType === 'movie') document.querySelectorAll('.tab-btn')[2].click(); else document.querySelectorAll('.tab-btn')[3].click(); } 
      else { const originalText = submitBtn.innerText; submitBtn.innerText = `✅ Ajouté : ${title} (${year})`; submitBtn.style.background = "#28a745"; setTimeout(() => { submitBtn.innerText = originalText; submitBtn.style.background = ""; }, 2000); }
    } catch (error) {} finally { loadingUI.style.display = 'none'; submitBtn.style.display = 'block'; }
  });

