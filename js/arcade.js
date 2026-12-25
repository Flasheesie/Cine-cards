  // =========================================================================
  // --- LOGIQUE DES MINI JEUX ARCADE (AVEC BOUTON REJOUER + ZÉRO ALERTE BLOQUANTE) ---
  // =========================================================================
  function checkArcadeAvailability() {
    const container = document.getElementById('arcade-container');
    let msg = document.getElementById('arcade-locked-msg');
    if (!msg) {
      msg = document.createElement('div');
      msg.id = 'arcade-locked-msg';
      msg.style.cssText = 'grid-column: 1 / -1; padding: 30px; border: 2px dashed rgba(255,255,255,0.2); color: rgba(255,255,255,0.5); border-radius: 15px;';
      msg.textContent = "Pour allumer les bornes d'arcade, tu dois forger au moins 4 cartes dans ta collection.";
      container.appendChild(msg);
    }
    const locked = myMovies.length < 4;
    msg.style.display = locked ? 'block' : 'none';
    container.querySelectorAll('.arcade-cabinet').forEach(el => { el.style.display = locked ? 'none' : ''; });
  }

  // --- JEU 1 : L'AFFICHE MYSTÈRE ---
  let mysteryScore = 0; let currentMysteryMovie = null;
  window.initMysteryGame = function() {
    if (myMovies.length < 4) return;
    mysteryScore = 0;
    document.getElementById('mystery-score').innerText = mysteryScore;
    const postBar = document.getElementById('mystery-postgame');
    if (postBar) { postBar.style.display = 'none'; postBar.innerHTML = ''; }
    document.getElementById('game-mystery-overlay').classList.add('show');
    nextMysteryRound();
  };

  function nextMysteryRound() {
    const choices = [...myMovies].sort(() => 0.5 - Math.random()).slice(0, 4);
    currentMysteryMovie = choices[Math.floor(Math.random() * 4)];
    const poster = document.getElementById('mystery-image');
    poster.style.backgroundImage = `url('${currentMysteryMovie.poster}')`;
    poster.className = 'mystery-poster blurred';
    const postBar = document.getElementById('mystery-postgame');
    if (postBar) { postBar.style.display = 'none'; postBar.innerHTML = ''; }
    const choicesContainer = document.getElementById('mystery-choices');
    choicesContainer.innerHTML = '';
    choices.forEach(c => {
      const btn = document.createElement('button');
      btn.className = 'mystery-btn';
      btn.innerText = c.title;
      btn.onclick = () => handleMysteryGuess(btn, c.title === currentMysteryMovie.title);
      choicesContainer.appendChild(btn);
    });
  }

  function handleMysteryGuess(btn, isCorrect) {
    document.querySelectorAll('#mystery-choices .mystery-btn').forEach(b => b.disabled = true);
    if (isCorrect) {
      btn.classList.add('correct');
      mysteryScore++;
      document.getElementById('mystery-score').innerText = mysteryScore;
      document.getElementById('mystery-image').className = 'mystery-poster revealed';
      setTimeout(nextMysteryRound, 950);
    } else {
      btn.classList.add('wrong');
      const container = document.getElementById('mystery-container');
      container.classList.add('shake-effect');
      document.getElementById('mystery-image').className = 'mystery-poster revealed';
      document.querySelectorAll('#mystery-choices .mystery-btn').forEach(b => {
        if (b.innerText === currentMysteryMovie.title) b.classList.add('correct');
      });
      setTimeout(() => container.classList.remove('shake-effect'), 500);

      let isRecord = false;
      if (mysteryScore > (appSettings.highScores.mystery || 0)) {
        appSettings.highScores.mystery = mysteryScore;
        isRecord = true;
        localStorage.setItem('thomasSettings_v74', JSON.stringify(appSettings));
        updateHighScoresDisplay();
        scheduleCloudSync();
      }

      const postBar = document.getElementById('mystery-postgame');
      if (postBar) {
        postBar.style.display = 'flex';
        postBar.innerHTML = `
          <div style="width:100%; font-family:'Rajdhani'; font-size:20px; font-weight:bold; color:${isRecord ? 'var(--gold)' : 'var(--danger)'}; margin-bottom:4px;">
            ${isRecord ? '🏆 NOUVEAU RECORD !' : '💥 GAME OVER !'} Score final : ${mysteryScore}
          </div>
          <button class="btn-replay-arcade" onclick="initMysteryGame()">🔄 Rejouer</button>
          <button class="btn-quit-arcade" onclick="closeGame('mystery')">Quitter</button>
        `;
      }
    }
  }

  // --- JEU 2 : LA MACHINE TEMPORELLE ---
  let chronoScore = 0; let currentChronoMovie = null;
  window.initChronoGame = function() {
    const validMovies = myMovies.filter(m => m.year && m.year !== "N/A" && !isNaN(parseInt(m.year)));
    if (validMovies.length < 4) { alert("Pas assez d'œuvres avec une date de sortie valide."); return; }
    chronoScore = 0;
    document.getElementById('chrono-score').innerText = chronoScore;
    const postBar = document.getElementById('chrono-postgame');
    if (postBar) { postBar.style.display = 'none'; postBar.innerHTML = ''; }
    document.getElementById('game-chrono-overlay').classList.add('show');
    nextChronoRound(validMovies);
  };

  function nextChronoRound(validMovies) {
    currentChronoMovie = validMovies[Math.floor(Math.random() * validMovies.length)];
    document.getElementById('chrono-poster').style.backgroundImage = `url('${currentChronoMovie.poster}')`;
    document.getElementById('chrono-title').innerText = currentChronoMovie.title;
    const postBar = document.getElementById('chrono-postgame');
    if (postBar) { postBar.style.display = 'none'; postBar.innerHTML = ''; }

    const realYear = parseInt(currentChronoMovie.year);
    const yearSet = new Set([realYear]);
    const offsets = [-7, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 7].sort(() => 0.5 - Math.random());
    for (let offset of offsets) {
      let candidate = realYear + offset;
      if (candidate > 1880 && candidate <= new Date().getFullYear()) yearSet.add(candidate);
      if (yearSet.size === 4) break;
    }
    for (let gap = 8; yearSet.size < 4; gap++) {
      yearSet.add(realYear - gap);
    }
    const choices = Array.from(yearSet).sort(() => 0.5 - Math.random());
    const choicesContainer = document.getElementById('chrono-choices');
    choicesContainer.innerHTML = '';
    choices.forEach(y => {
      const btn = document.createElement('button');
      btn.className = 'mystery-btn';
      btn.innerText = y;
      btn.onclick = () => handleChronoGuess(btn, y === realYear, validMovies);
      choicesContainer.appendChild(btn);
    });
  }

  function handleChronoGuess(btn, isCorrect, validMovies) {
    document.querySelectorAll('#chrono-choices .mystery-btn').forEach(b => b.disabled = true);
    if (isCorrect) {
      btn.classList.add('correct');
      chronoScore++;
      document.getElementById('chrono-score').innerText = chronoScore;
      setTimeout(() => nextChronoRound(validMovies), 850);
    } else {
      btn.classList.add('wrong');
      const container = document.getElementById('chrono-container');
      container.classList.add('shake-effect');
      document.querySelectorAll('#chrono-choices .mystery-btn').forEach(b => {
        if (parseInt(b.innerText) === parseInt(currentChronoMovie.year)) b.classList.add('correct');
      });
      setTimeout(() => container.classList.remove('shake-effect'), 500);

      let isRecord = false;
      if (chronoScore > (appSettings.highScores.chrono || 0)) {
        appSettings.highScores.chrono = chronoScore;
        isRecord = true;
        localStorage.setItem('thomasSettings_v74', JSON.stringify(appSettings));
        updateHighScoresDisplay();
        scheduleCloudSync();
      }

      const postBar = document.getElementById('chrono-postgame');
      if (postBar) {
        postBar.style.display = 'flex';
        postBar.innerHTML = `
          <div style="width:100%; font-family:'Rajdhani'; font-size:20px; font-weight:bold; color:${isRecord ? 'var(--gold)' : 'var(--danger)'}; margin-bottom:4px;">
            ${isRecord ? '🏆 NOUVEAU RECORD !' : `💥 Raté ! C'était en ${currentChronoMovie.year}.`} Score final : ${chronoScore}
          </div>
          <button class="btn-replay-arcade" onclick="initChronoGame()">🔄 Rejouer</button>
          <button class="btn-quit-arcade" onclick="closeGame('chrono')">Quitter</button>
        `;
      }
    }
  }

  // --- JEU 3 : L'ŒIL DU CRITIQUE ---
  let criticScore = 0; let currentCriticMovie = null;
  window.initCriticGame = function() {
    if (myMovies.length < 1) return;
    criticScore = 0;
    document.getElementById('critic-score').innerText = criticScore;
    document.getElementById('game-critic-overlay').classList.add('show');
    nextCriticRound();
  };

  function nextCriticRound() {
    currentCriticMovie = myMovies[Math.floor(Math.random() * myMovies.length)];
    document.getElementById('critic-poster').style.backgroundImage = `url('${currentCriticMovie.poster}')`;
    document.getElementById('critic-title').innerText = currentCriticMovie.title;
    const slider = document.getElementById('critic-slider');
    slider.value = 5.0;
    document.getElementById('critic-slider-val').innerText = "5.0";
    slider.disabled = false;
    document.getElementById('critic-result').innerText = "";

    const actionsBar = document.getElementById('critic-actions-bar');
    if (actionsBar) {
      actionsBar.innerHTML = `<button class="btn-submit" id="critic-validate-btn" style="width: auto; padding: 12px 42px; font-size: 19px; margin: 0;" onclick="validateCriticGuess()">Valider ma note</button>`;
    }
  }

  window.updateCriticSlider = function(val) {
    document.getElementById('critic-slider-val').innerText = parseFloat(val).toFixed(1);
  };

  window.validateCriticGuess = function() {
    const slider = document.getElementById('critic-slider');
    const guessed = parseFloat(slider.value);
    const realRating = parseFloat(currentCriticMovie.rating);
    slider.disabled = true;
    const diff = Math.abs(guessed - realRating);
    const resDiv = document.getElementById('critic-result');
    const actionsBar = document.getElementById('critic-actions-bar');

    if (diff <= 0.5) {
      resDiv.innerHTML = `<span style="color: var(--success); font-weight: bold; font-size: 19px;">✔ Exact ! La note TMDB est de ${realRating}</span>`;
      criticScore++;
      document.getElementById('critic-score').innerText = criticScore;
      if (actionsBar) {
        actionsBar.innerHTML = `<button class="btn-submit" style="width: auto; padding: 12px 42px; font-size: 19px; margin: 0;" onclick="nextCriticRound()">Suivant ➔</button>`;
      }
    } else {
      let isRecord = false;
      if (criticScore > (appSettings.highScores.critic || 0)) {
        appSettings.highScores.critic = criticScore;
        isRecord = true;
        localStorage.setItem('thomasSettings_v74', JSON.stringify(appSettings));
        updateHighScoresDisplay();
        scheduleCloudSync();
      }
      resDiv.innerHTML = `<span style="color: var(--danger); font-weight: bold; font-size: 19px;">💥 Raté ! La vraie note était ${realRating} • ${isRecord ? '🏆 Record : ' : 'Score : '}${criticScore}</span>`;
      if (actionsBar) {
        actionsBar.innerHTML = `
          <button class="btn-replay-arcade" onclick="initCriticGame()">🔄 Rejouer</button>
          <button class="btn-quit-arcade" onclick="closeGame('critic')">Quitter</button>
        `;
      }
    }
  };

  window.closeGame = function(gameId) { document.getElementById(`game-${gameId}-overlay`).classList.remove('show'); };

