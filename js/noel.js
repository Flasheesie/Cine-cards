  // =========================================================================
  // --- ÉVÉNEMENT SPÉCIAL NOËL & GESTIONNAIRE DE SKINS (TITRE + SYNOPSIS) ---
  // =========================================================================
  // Normalisation conservant les séparations de mots (évite les faux positifs par collage de lettres)
  function normalizeWords(str) {
    return (str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  // Titres exacts courts vérifiés uniquement sur le titre (évite par ex. "elfe" dans un synopsis fantasy)
  const XMAS_EXACT_TITLES = new Set([
    'elf',
    'elfe',
    'klaus',
    'noelle',
    'spirited',
    'holidate',
    'krampus',
    'scrooge'
  ]);

  // Liste réduite des mots-clés essentiels de Noël (testés avec frontières de mots sur le titre et le synopsis)
  const XMAS_KEYWORDS = [
    'noel',
    'christmas',
    'xmas',
    'santa claus',
    'grinch',
    'casse noisette',
    'nutcracker',
    'pole express',
    'polar express'
  ];

  const XMAS_REGEX = new RegExp(
    `\\b(${XMAS_KEYWORDS.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`,
    'i'
  );

  function isChristmasMovie(movie) {
    if (!movie || movie.type !== 'Film') return false;

    const cleanTitle = normalizeWords(movie.title);
    if (cleanTitle) {
      if (XMAS_EXACT_TITLES.has(cleanTitle)) return true;
      if (XMAS_REGEX.test(cleanTitle)) return true;
    }

    const cleanSynopsis = normalizeWords(movie.synopsis);
    if (cleanSynopsis && XMAS_REGEX.test(cleanSynopsis)) {
      return true;
    }

    return false;
  }

  function detectChristmasMovies() {
    return (Array.isArray(myMovies) ? myMovies : []).filter(isChristmasMovie);
  }

  function applyActiveSkin() {
    const skin = appSettings.activeSkin || 'default';
    if (skin === 'christmas') {
      document.body.classList.add('theme-christmas');
      ensureGarlandBulbs();
      ensureSnowflakes();
      startSnowPhysics2D();
    } else {
      document.body.classList.remove('theme-christmas');
      stopSnowPhysics2D();
    }
  }

  // =========================================================================
  // --- MOTEUR PHYSIQUE DE NEIGE 2D NATUREL (ANCRÉ AU DOM + COURBES DE BÉZIER DOUCES) ---
  // =========================================================================
  let snowPhysicsAnimId = null;
  let physSnowflakes = [];
  let physAvalancheDrops = [];
  let physSnowLedges = new Map();
  let physActiveLedges = [];
  let physLastScanTime = 0;
  let physMouse = { x: -1000, y: -1000, vx: 0, vy: 0, prevX: -1000, prevY: -1000 };
  let physWindX = 0;

  window.addEventListener('mousemove', (e) => {
    physMouse.vx = e.clientX - physMouse.prevX;
    physMouse.vy = e.clientY - physMouse.prevY;
    physMouse.x = e.clientX;
    physMouse.y = e.clientY;
    physMouse.prevX = e.clientX;
    physMouse.prevY = e.clientY;
    physWindX = ((e.clientX / window.innerWidth) - 0.5) * 0.65;
  });

  // Crée ou récupère le petit canvas local ancré directement sur le bloc HTML
  // -> Garantit que la neige reste 100% soudée au bloc même lors d'un scroll ultra-rapide !
  function ensureLedgeData(el) {
    const usableW = Math.max(40, el.offsetWidth - 28);
    const numNodes = Math.max(12, Math.min(70, Math.floor(usableW / 12)));
    let data = physSnowLedges.get(el);

    if (!data || Math.abs(data.nodes.length - numNodes) > 4 || !el.contains(data.canvas)) {
      if (data && data.canvas && data.canvas.parentNode) {
        data.canvas.parentNode.removeChild(data.canvas);
      }
      const capCanvas = document.createElement('canvas');
      capCanvas.className = 'snow-cap-canvas';
      capCanvas.width = usableW;
      capCanvas.height = 20;
      el.appendChild(capCanvas);

      // Profil organique propre à chaque bloc : bords effilés + légères ondulations naturelles (jamais un bloc plat)
      const maxH = el.classList.contains('tab-btn') ? 5.5 : 10.5;
      const seed1 = Math.random() * Math.PI * 2;
      const seed2 = Math.random() * Math.PI * 2;
      const profile = new Float32Array(numNodes);
      for (let i = 0; i < numNodes; i++) {
        const t = i / (numNodes - 1);
        // Enveloppe douce qui part de 0 aux coins arrondis et monte progressivement
        const edgeTaper = Math.pow(Math.sin(t * Math.PI), 0.65);
        // Ondulations naturelles de congère
        const wave = 0.78 + 0.14 * Math.sin(t * Math.PI * 3 + seed1) + 0.08 * Math.cos(t * Math.PI * 5 + seed2);
        profile[i] = maxH * edgeTaper * wave;
      }

      data = {
        el: el,
        canvas: capCanvas,
        ctx: capCanvas.getContext('2d'),
        nodes: new Float32Array(numNodes),
        profile: profile,
        maxH: maxH,
        dirty: false
      };
      physSnowLedges.set(el, data);
    } else if (data.canvas.width !== usableW) {
      data.canvas.width = usableW;
      data.dirty = true;
    }
    return data;
  }

  // Dessine la congère avec une courbe de Bézier lisse (zéro effet bloc ou escalier)
  function drawSmoothSnowCap(data) {
    const ctx = data.ctx;
    const w = data.canvas.width;
    const h = data.canvas.height;
    const nodes = data.nodes;
    const n = nodes.length;
    const baseLineY = 15; // Niveau exact de la bordure supérieure du panneau

    ctx.clearRect(0, 0, w, h);

    let maxVal = 0;
    for (let i = 0; i < n; i++) {
      if (nodes[i] > maxVal) maxVal = nodes[i];
    }
    if (maxVal < 0.15) return;

    const stepX = w / (n - 1);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, baseLineY + 1.5);

    // Premier point
    ctx.lineTo(0, baseLineY);

    // Courbe quadratique lissée entre chaque noeud
    for (let i = 0; i < n - 1; i++) {
      const x0 = i * stepX;
      const y0 = baseLineY - nodes[i];
      const x1 = (i + 1) * stepX;
      const y1 = baseLineY - nodes[i + 1];
      const midX = (x0 + x1) * 0.5;
      const midY = (y0 + y1) * 0.5;
      if (i === 0) {
        ctx.lineTo(x0, y0);
      }
      ctx.quadraticCurveTo(x0, y0, midX, midY);
    }

    ctx.lineTo(w, baseLineY);
    ctx.lineTo(w, baseLineY + 1.5);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, baseLineY - data.maxH, 0, baseLineY + 2);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.65, 'rgba(235, 246, 255, 0.82)');
    grad.addColorStop(1, 'rgba(200, 230, 255, 0.45)');

    ctx.fillStyle = grad;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.45)';
    ctx.shadowBlur = 4;
    ctx.fill();
    ctx.restore();
  }

  function scanPhysicsColliders() {
    const appContent = document.getElementById('app-content');
    if (!appContent || !appContent.classList.contains('loaded')) return;

    const selectors = '.tab-content.active .glass-panel, .tab-content.active .arcade-cabinet';
    const elements = document.querySelectorAll(selectors);
    const list = [];

    elements.forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width < 60 || r.height < 30) return;
      if (r.bottom < -100 || r.top > window.innerHeight + 100) return;
      const data = ensureLedgeData(el);
      list.push(data);
    });

    physActiveLedges = list;
  }

  function spawnAvalancheParticle(x, y, vx, vy, radius) {
    if (physAvalancheDrops.length > 140) return;
    physAvalancheDrops.push({
      x: x,
      y: y,
      vx: vx,
      vy: vy,
      r: radius || (Math.random() * 1.8 + 1.0),
      opacity: Math.random() * 0.35 + 0.5,
      ignoreTopY: y + 12
    });
  }

  function startSnowPhysics2D() {
    const canvas = document.getElementById('snow-physics-canvas');
    if (!canvas || snowPhysicsAnimId) return;
    // Trop lourd pour un téléphone : on garde seulement les flocons animés
    if (window.matchMedia('(hover: none)').matches) return;
    const ctx = canvas.getContext('2d');
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      scanPhysicsColliders();
    };
    resize();
    window.addEventListener('resize', resize);

    // Débit doux, calme et naturel : 60 flocons lents et feutrés
    physSnowflakes = Array.from({ length: 60 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: Math.random() * 2.1 + 1.0,
      speedY: Math.random() * 0.55 + 0.38,
      drift: Math.random() * 0.4 - 0.2,
      opacity: Math.random() * 0.45 + 0.3,
      wobble: Math.random() * Math.PI * 2
    }));

    function tickSnowPhysics(now) {
      if (!document.body.classList.contains('theme-christmas')) {
        snowPhysicsAnimId = null;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!physLastScanTime || now - physLastScanTime > 250) {
        scanPhysicsColliders();
        physLastScanTime = now;
      }

      // Lecture directe des coordonnées fraîches au frame actuel (aucun décalage pendant le scroll)
      const currentRects = [];
      for (let d of physActiveLedges) {
        const r = d.el.getBoundingClientRect();
        if (r.bottom < -20 || r.top > canvas.height + 20) continue;
        currentRects.push({
          data: d,
          left: r.left + 14,
          right: r.right - 14,
          top: r.top,
          width: Math.max(20, r.width - 28)
        });
      }
      currentRects.sort((a, b) => a.top - b.top);

      // 1. PHYSIQUE DOUCE DES CONGÈRES & BALAYAGE SOURIS
      for (let item of currentRects) {
        const d = item.data;
        const nodes = d.nodes;
        const profile = d.profile;
        const n = nodes.length;
        const stepX = item.width / (n - 1);

        // Interaction souris sur le rebord supérieur du bloc
        if (physMouse.y >= item.top - 18 && physMouse.y <= item.top + 14 &&
            physMouse.x >= item.left - 18 && physMouse.x <= item.right + 18) {
          const hitRadius = 34;
          for (let i = 1; i < n - 1; i++) {
            const nx = item.left + i * stepX;
            const dist = Math.abs(nx - physMouse.x);
            if (dist < hitRadius && nodes[i] > 0.25) {
              const factor = (1 - dist / hitRadius) * 0.55;
              const removed = nodes[i] * factor;
              nodes[i] -= removed;
              d.dirty = true;

              const pushDir = Math.abs(physMouse.vx) > 0.8
                ? Math.sign(physMouse.vx)
                : (nx < (item.left + item.right) * 0.5 ? -1 : 1);

              const targetNeighbor = i + pushDir * 2;
              if (targetNeighbor > 0 && targetNeighbor < n - 1) {
                nodes[targetNeighbor] = Math.min(profile[targetNeighbor], nodes[targetNeighbor] + removed * 0.35);
              }

              if (removed > 0.18 && Math.random() < 0.75) {
                const kickVx = pushDir * (Math.random() * 1.8 + 0.8) + (physMouse.vx * 0.16);
                const kickVy = -Math.random() * 1.1 - 0.2;
                spawnAvalancheParticle(nx, item.top - nodes[i], kickVx, kickVy, Math.random() * 1.7 + 1.0);
              }
            }
          }
        }

        // Lissage organique continu entre points voisins (donne un galbe de neige naturel)
        nodes[0] = 0;
        nodes[n - 1] = 0;
        for (let i = 1; i < n - 1; i++) {
          const avgNeighbors = (nodes[i - 1] + nodes[i + 1]) * 0.5;
          const diff = nodes[i] - avgNeighbors;
          if (Math.abs(diff) > 0.08) {
            nodes[i] -= diff * 0.22;
            nodes[i - 1] += diff * 0.09;
            nodes[i + 1] += diff * 0.09;
            d.dirty = true;
          }
          // Si la neige dépasse le galbe naturel à cet endroit, elle glisse doucement vers les bords
          if (nodes[i] > profile[i]) {
            const excess = nodes[i] - profile[i];
            nodes[i] = profile[i];
            const dir = i < n / 2 ? -1 : 1;
            if (i + dir > 0 && i + dir < n - 1) {
              nodes[i + dir] += excess * 0.6;
            } else if (Math.random() < 0.35) {
              const dropX = dir < 0 ? item.left + 2 : item.right - 2;
              spawnAvalancheParticle(dropX, item.top, dir * (Math.random() * 0.9 + 0.4), Math.random() * 0.5, 1.5);
            }
            d.dirty = true;
          }
        }
        nodes[0] = 0;
        nodes[n - 1] = 0;

        if (d.dirty) {
          drawSmoothSnowCap(d);
          d.dirty = false;
        }
      }

      // 2. CHUTE LENTE & NATURELLE DES FLOCONS
      for (let f of physSnowflakes) {
        f.wobble += 0.018;
        const prevY = f.y;
        f.y += f.speedY;
        f.x += f.drift + Math.sin(f.wobble) * 0.25 + physWindX * 0.35;

        let landed = false;
        for (let item of currentRects) {
          if (f.x >= item.left + 6 && f.x <= item.right - 6) {
            const d = item.data;
            const n = d.nodes.length;
            const rel = (f.x - item.left) / item.width;
            const idx = Math.min(n - 2, Math.max(1, Math.round(rel * (n - 1))));
            const surfaceY = item.top - d.nodes[idx];

            if (prevY <= surfaceY + 2 && f.y >= surfaceY - 1) {
              // Dépôt très doux et étalé sur une petite cloche gaussienne pour éviter tout effet "bloc"
              const gain = f.r * 0.09;
              for (let offset = -2; offset <= 2; offset++) {
                const j = idx + offset;
                if (j > 0 && j < n - 1) {
                  const weight = offset === 0 ? 1 : (Math.abs(offset) === 1 ? 0.65 : 0.25);
                  d.nodes[j] = Math.min(d.profile[j] + 0.6, d.nodes[j] + gain * weight);
                }
              }
              d.dirty = true;
              landed = true;
              break;
            }
          }
        }

        if (landed) {
          f.y = -8;
          f.x = Math.random() * canvas.width;
          continue;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity})`;
        ctx.fill();

        if (f.y > canvas.height + 5) { f.y = -5; f.x = Math.random() * canvas.width; }
        if (f.x > canvas.width + 5) f.x = -5;
        if (f.x < -5) f.x = canvas.width + 5;
      }

      // 3. GOUTTELETTES DE NEIGE CHASSÉES SUR LES CÔTÉS
      for (let i = physAvalancheDrops.length - 1; i >= 0; i--) {
        const p = physAvalancheDrops[i];
        const prevPY = p.y;
        p.vy += 0.12;
        p.vx *= 0.98;
        p.x += p.vx;
        p.y += p.vy;
        p.opacity -= 0.006;

        let caughtLower = false;
        if (p.y > p.ignoreTopY) {
          for (let item of currentRects) {
            if (item.top > p.ignoreTopY && p.x >= item.left + 6 && p.x <= item.right - 6) {
              const d = item.data;
              const n = d.nodes.length;
              const idx = Math.min(n - 2, Math.max(1, Math.round(((p.x - item.left) / item.width) * (n - 1))));
              const surfaceY = item.top - d.nodes[idx];
              if (prevPY <= surfaceY + 4 && p.y >= surfaceY - 1) {
                d.nodes[idx] = Math.min(d.profile[idx], d.nodes[idx] + p.r * 0.12);
                d.dirty = true;
                caughtLower = true;
                break;
              }
            }
          }
        }

        if (caughtLower || p.y > canvas.height + 10 || p.opacity <= 0.04) {
          physAvalancheDrops.splice(i, 1);
          continue;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(240, 248, 255, ${p.opacity})`;
        ctx.fill();
      }

      physMouse.vx *= 0.8;
      physMouse.vy *= 0.8;

      snowPhysicsAnimId = requestAnimationFrame(tickSnowPhysics);
    }

    snowPhysicsAnimId = requestAnimationFrame(tickSnowPhysics);
  }

  function stopSnowPhysics2D() {
    if (snowPhysicsAnimId) {
      cancelAnimationFrame(snowPhysicsAnimId);
      snowPhysicsAnimId = null;
    }
    physSnowLedges.forEach(data => {
      if (data.canvas && data.canvas.parentNode) {
        data.canvas.parentNode.removeChild(data.canvas);
      }
    });
    physSnowLedges.clear();
    physActiveLedges = [];
    physAvalancheDrops = [];
    const canvas = document.getElementById('snow-physics-canvas');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function ensureGarlandBulbs() {
    const bar = document.getElementById('xmas-garland-bar');
    if (!bar || bar.children.length > 0) return;
    const colors = ['b-red', 'b-gold', 'b-green', 'b-blue'];
    const bulbCount = Math.max(18, Math.floor(window.innerWidth / 48));
    let html = '';
    for (let i = 0; i < bulbCount; i++) {
      html += `<span class="xmas-bulb ${colors[i % colors.length]}" style="animation-delay:${(i % 4) * 0.35}s;"></span>`;
    }
    bar.innerHTML = html;
  }

  function ensureSnowflakes() {
    const container = document.getElementById('snow-container');
    if (!container || container.children.length > 0) return;
    const flakes = ['❄', '❅', '✨'];
    for (let i = 0; i < 18; i++) {
      const span = document.createElement('span');
      const isGold = i % 5 === 0;
      span.className = isGold ? 'snowflake gold-spark' : 'snowflake';
      span.innerText = isGold ? '✨' : flakes[i % 2];
      span.style.left = Math.random() * 100 + 'vw';
      span.style.fontSize = (8 + Math.random() * 10) + 'px';
      span.style.opacity = (0.25 + Math.random() * 0.35).toFixed(2);
      span.style.animationDuration = (11 + Math.random() * 14) + 's';
      span.style.animationDelay = (-Math.random() * 15) + 's';
      container.appendChild(span);
    }
  }

  window.openChristmasModal = function() {
    renderChristmasModal();
    document.getElementById('christmas-overlay').classList.add('show');
  };

  window.closeChristmasModal = function() {
    document.getElementById('christmas-overlay').classList.remove('show');
  };

  document.getElementById('christmas-overlay').addEventListener('click', function(e) {
    if (e.target === this) closeChristmasModal();
  });

  function canUseSkin(skinId) {
    if (skinId === 'default') return true;
    const unlockedByQuest = (appSettings.unlockedSkins || []).includes(skinId);
    const unlockedByAdminBypass = (appSettings.pseudo === "Mr. Bonnet") && (appSettings.adminBypassSkins || []).includes(skinId);
    return unlockedByQuest || unlockedByAdminBypass;
  }

  window.equipSkin = function(skinId) {
    if (!canUseSkin(skinId)) return;
    appSettings.activeSkin = skinId;
    applyActiveSkin();
    saveDataLocalOnly();
    scheduleCloudSync();
    renderChristmasModal();
  };

  // Validation légitime de la quête (uniquement si les 20 films sont vraiment dans la collection)
  window.unlockChristmasReward = function() {
    const xmasFilms = detectChristmasMovies();
    if (xmasFilms.length < 20) {
      alert(`🎅 Il te manque encore ${20 - xmasFilms.length} film(s) de Noël visionné(s) dans ta collection pour valider la quête !`);
      return;
    }
    if (!Array.isArray(appSettings.unlockedSkins)) appSettings.unlockedSkins = ['default'];
    if (!appSettings.unlockedSkins.includes('christmas')) {
      appSettings.unlockedSkins.push('christmas');
    }
    appSettings.activeSkin = 'christmas';
    applyActiveSkin();
    saveDataLocalOnly();
    scheduleCloudSync();
    renderChristmasModal();
    alert("🎄 Félicitations ! Quête validée à 100% ! Le Skin Magie de Noël est débloqué et équipé !");
  };

  // Pass Admin : débloque l'aperçu/équipement dans le vestiaire SANS marquer la quête comme terminée
  window.toggleAdminBypassChristmas = function() {
    if (appSettings.pseudo !== "Mr. Bonnet") return;
    if (!Array.isArray(appSettings.adminBypassSkins)) appSettings.adminBypassSkins = [];

    const idx = appSettings.adminBypassSkins.indexOf('christmas');
    if (idx === -1) {
      appSettings.adminBypassSkins.push('christmas');
      appSettings.activeSkin = 'christmas';
    } else {
      appSettings.adminBypassSkins.splice(idx, 1);
      if (appSettings.activeSkin === 'christmas' && !(appSettings.unlockedSkins || []).includes('christmas')) {
        appSettings.activeSkin = 'default';
      }
    }
    applyActiveSkin();
    saveDataLocalOnly();
    scheduleCloudSync();
    renderChristmasModal();
  };

  function renderChristmasModal() {
    const body = document.getElementById('christmas-modal-body');
    if (!body) return;

    const xmasFilms = detectChristmasMovies();
    const count = xmasFilms.length;
    const target = 20;
    const pct = Math.min(Math.round((count / target) * 100), 100);
    const isQuestCompleted = (appSettings.unlockedSkins || []).includes('christmas');
    const isAdmin = appSettings.pseudo === "Mr. Bonnet";
    const hasAdminTestPass = isAdmin && (appSettings.adminBypassSkins || []).includes('christmas');
    const canEquipXmas = isQuestCompleted || hasAdminTestPass;

    const chipsHtml = xmasFilms.length > 0
      ? xmasFilms.map(m => `<span class="xmas-movie-chip">🎬 ${m.title} (${m.year})</span>`).join('')
      : `<span style="color:#888; font-size:12px;">Aucun film de Noël détecté pour le moment.</span>`;

    const scanStatusText = `✔ Détection automatique active (Analyse du titre & du synopsis)`;

    body.innerHTML = `
      <div class="xmas-progress-box">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:6px;">
          <strong style="color:var(--gold); font-family:'Rajdhani'; font-size:19px;">🎁 Quête : 20 Films de Noël Visionnés</strong>
          <span style="color:${isQuestCompleted ? 'var(--success)' : 'var(--gold)'}; font-weight:bold; font-size:15px;">
            ${count} / ${target} (${pct}%) ${isQuestCompleted ? '• ✔ Quête Validée' : '• En cours'}
          </span>
        </div>
        <div class="progress-bar-bg" style="height:12px; margin-bottom:10px;">
          <div class="progress-bar-fill" style="width:${pct}%; background: linear-gradient(90deg, #ff2a55, #ffd700, #00ff88);"></div>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <span id="xmas-tmdb-scan-status" style="font-size:11px; color:var(--neon-blue);">${scanStatusText}</span>
        </div>
        <div style="max-height:125px; overflow-y:auto; padding:6px; background:rgba(0,0,0,0.35); border-radius:8px; margin-bottom:10px;">
          ${chipsHtml}
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">
          ${!isQuestCompleted
            ? `<button class="btn-submit" style="margin:0; flex:1; background:linear-gradient(90deg, #ff2a55, #00c853);" onclick="unlockChristmasReward()">🔍 Vérifier & Valider la Quête (${count}/${target})</button>`
            : `<div style="color:var(--success); font-weight:bold; font-size:13px;">✔ Quête terminée ! Récompense débloquée définitivement.</div>`
          }
          ${isAdmin
            ? `<button class="btn-sync" style="margin:0; border-color:${hasAdminTestPass ? 'var(--gold)' : 'var(--danger)'}; color:${hasAdminTestPass ? 'var(--gold)' : 'var(--danger)'}; font-size:12px; padding:10px 14px;" onclick="toggleAdminBypassChristmas()" title="Active ou désactive l'accès test au skin sans valider la quête">
                ${hasAdminTestPass ? '🛡️ Pass Admin Test : ACTIF (Désactiver)' : '🛡️ Pass Admin : Tester le Skin'}
              </button>`
            : ''
          }
        </div>
        ${hasAdminTestPass && !isQuestCompleted
          ? `<div style="margin-top:8px; font-size:11px; color:var(--gold);">ℹ️ Mode Aperçu Admin actif : tu peux équiper le skin librement tout en continuant ta quête (${count}/20).</div>`
          : ''
        }
      </div>

      <h3 style="color:var(--neon-blue); font-family:'Rajdhani'; text-transform:uppercase; margin:0 0 10px 0; font-size:20px;">🎨 Menu Permanent des Skins</h3>

      <div class="skin-card ${appSettings.activeSkin === 'default' ? 'active-skin' : ''}">
        <div>
          <div style="font-weight:bold; color:#fff; font-size:15px;">🌌 Cyber Néon (Classique)</div>
          <div style="font-size:12px; color:#888;">Ambiance originale bleu cyan & rose néon.</div>
        </div>
        ${appSettings.activeSkin === 'default'
          ? `<span style="color:var(--gold); font-weight:bold; font-size:12px;">✔ Équipé</span>`
          : `<button class="btn-sync" style="margin:0; padding:6px 14px; font-size:12px;" onclick="equipSkin('default')">Équiper</button>`
        }
      </div>

      <div class="skin-card ${appSettings.activeSkin === 'christmas' ? 'active-skin' : ''}">
        <div>
          <div style="font-weight:bold; color:var(--gold); font-size:15px;">🎄 Magie de Noël (100% Féerique)</div>
          <div style="font-size:12px; color:#aaa;">Guirlande lumineuse, aurore boréale, traîneau du Père Noël, neige dorée & givre.</div>
        </div>
        ${!canEquipXmas
          ? `<span style="color:#888; font-size:12px;">🔒 Verrouillé (${count}/${target})</span>`
          : (appSettings.activeSkin === 'christmas'
              ? `<span style="color:var(--gold); font-weight:bold; font-size:12px;">✔ Équipé ${!isQuestCompleted ? '(Test Admin)' : ''}</span>`
              : `<button class="btn-sync" style="margin:0; padding:6px 14px; font-size:12px; border-color:var(--gold); color:var(--gold);" onclick="equipSkin('christmas')">Équiper</button>`
            )
        }
      </div>
    `;
  }

