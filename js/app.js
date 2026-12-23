/**
 * The Alchemist — Hand-Inked Parchment Edition
 *
 * Crafting Algorithm:
 * 1. Start the game & load elements/recipes JSON.
 * 2. Display initial starter elements (Fire, Water, Earth, Air) + saved progress.
 * 3. Allow the player to select two elements (click or drag-and-drop).
 * 4. Normalize both IDs alphabetically so ingredient order does not matter.
 * 5. Look up the normalized key in the recipe map:
 *    - If found: resolve result element, check if already discovered, add if new (no duplicates).
 *    - Otherwise: display a no-reaction message.
 * 6. Save progress in LocalStorage.
 * 7. Repeat across Laboratory, Recipe Book, Collection, and Journal views.
 */
(function () {
  "use strict";

  const STORAGE_KEY = "the-alchemist.progress.v1";

  const CATEGORY_META = {
    all: { label: "All" },
    base: { label: "Base" },
    matter: { label: "Matter" },
    weather: { label: "Weather" },
    nature: { label: "Nature" },
    life: { label: "Life" },
    craft: { label: "Craft" },
    arcane: { label: "Arcane" },
  };

  function makeRecipeKey(idA, idB) {
    return [String(idA), String(idB)].sort().join("+");
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /** Render bespoke hand-inked illustration when available, else styled emblem. */
  function renderElementMedia(el, imgClass, emojiClass) {
    if (el.art) {
      return `<img class="${imgClass}" src="${escapeHtml(el.art)}" alt="" draggable="false">`;
    }
    return `<span class="${emojiClass}" aria-hidden="true">${escapeHtml(el.icon)}</span>`;
  }

  class ParticleFX {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.particles = [];
      this.rafId = null;
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }

    resize() {
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.width = Math.max(1, rect.width);
      this.height = Math.max(1, rect.height);
      this.canvas.width = Math.round(this.width * dpr);
      this.canvas.height = Math.round(this.height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    burst({ color = "#d99b38", count = 36, speed = 4.2, spread = "radial" } = {}) {
      this.resize();
      const cx = this.width / 2;
      const cy = this.height * 0.62;

      for (let i = 0; i < count; i++) {
        const angle = spread === "puff" ? -Math.PI / 2 + (Math.random() - 0.5) * 1.4 : Math.random() * Math.PI * 2;
        const mag = (spread === "puff" ? 0.9 : 1.2) + Math.random() * speed;
        this.particles.push({
          x: cx + (Math.random() - 0.5) * 26,
          y: cy + (Math.random() - 0.5) * 12,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - 1.1,
          size: spread === "puff" ? 4 + Math.random() * 5 : 2 + Math.random() * 3.8,
          alpha: 1,
          decay: 0.015 + Math.random() * 0.018,
          color: i % 3 === 0 ? "#fff4d2" : color,
          gravity: spread === "puff" ? -0.05 : 0.05,
        });
      }

      if (!this.rafId) {
        this.loop();
      }
    }

    loop() {
      this.ctx.clearRect(0, 0, this.width, this.height);
      const alive = [];

      for (const p of this.particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.98;
        p.alpha -= p.decay;

        if (p.alpha > 0.01) {
          this.ctx.save();
          this.ctx.globalAlpha = Math.max(0, p.alpha);
          this.ctx.fillStyle = p.color;
          this.ctx.shadowColor = p.color;
          this.ctx.shadowBlur = 9;
          this.ctx.beginPath();
          this.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          this.ctx.fill();
          this.ctx.restore();
          alive.push(p);
        }
      }

      this.particles = alive;
      if (this.particles.length > 0) {
        this.rafId = requestAnimationFrame(() => this.loop());
      } else {
        this.rafId = null;
        this.ctx.clearRect(0, 0, this.width, this.height);
      }
    }
  }

  class AlchemistGame {
    constructor() {
      this.elements = [];
      this.elementsById = new Map();
      this.recipes = [];
      this.recipeMap = new Map();
      this.starterIds = [];

      // Persisted state
      this.discovered = [];
      this.discoveredSet = new Set();
      this.discoveredRecipes = new Set();
      this.discoveryLog = []; // { type: 'new'|'known'|'none', a, b, result?, time }
      this.recipeOrigin = {}; // resultId -> { a, b }
      this.attempts = 0;
      this.soundEnabled = true;
      this.autoBrew = false;
      this.victoryShown = false;

      // Transient UI state
      this.activeView = "laboratory";
      this.slots = [null, null];
      this.labSearch = "";
      this.recipeFilter = "discovered";
      this.collectionCategory = "all";
      this.collectionSearch = "";
      this.collectionSort = "tier";
      this.newlyUnlockedIds = new Set();
      this.pulsingId = null;
      this.hintIndex = 0;
      this.autoBrewTimer = null;

      this.audio = new window.AlchemyAudio();
      this.fx = null;
      this.dom = {};
    }

    cacheDom() {
      const ids = [
        "altar",
        "fx-canvas",
        "slot-a",
        "slot-b",
        "slot-a-content",
        "slot-b-content",
        "btn-combine",
        "btn-clear",
        "btn-hint",
        "btn-hint-next",
        "btn-hint-close",
        "hint-banner",
        "hint-text",
        "result-card",
        "elements-count",
        "btn-toggle-search",
        "quick-search-wrap",
        "search-input",
        "elements-grid",
        "empty-filter",
        "progress-badge",
        "recent-list",
        "recipes-subtitle",
        "recipes-body",
        "collection-subtitle",
        "collection-search",
        "collection-sort",
        "filter-pills",
        "collection-grid",
        "journal-subtitle",
        "journal-body",
        "btn-settings",
        "settings-modal",
        "toggle-sound",
        "toggle-autobrew",
        "settings-progress-text",
        "btn-reset",
        "reset-modal",
        "btn-confirm-reset",
        "victory-modal",
        "victory-stats",
        "btn-victory-reset",
        "toast-region",
        "view-laboratory",
        "view-recipes",
        "view-collection",
        "view-journal",
      ];

      for (const id of ids) {
        this.dom[id] = document.getElementById(id);
      }
      this.fx = new ParticleFX(this.dom["fx-canvas"]);
    }

    async init() {
      this.cacheDom();
      await this.loadGameData();
      this.loadProgress();
      this.audio.setEnabled(this.soundEnabled);
      this.bindEvents();
      this.renderCategoryFilters();
      this.renderAll();
    }

    async loadGameData() {
      let elementsData = null;
      let recipesData = null;

      try {
        const [elRes, recRes] = await Promise.all([
          fetch("./data/elements.json", { cache: "no-store" }),
          fetch("./data/recipes.json", { cache: "no-store" }),
        ]);
        if (!elRes.ok || !recRes.ok) {
          throw new Error("Failed to fetch JSON data files");
        }
        [elementsData, recipesData] = await Promise.all([elRes.json(), recRes.json()]);
      } catch (err) {
        if (window.__ALCHEMIST_FALLBACK_DATA__) {
          elementsData = window.__ALCHEMIST_FALLBACK_DATA__.elements;
          recipesData = window.__ALCHEMIST_FALLBACK_DATA__.recipes;
        } else {
          this.showResultNone("Unable to load elements and recipes JSON data.");
          throw err;
        }
      }

      this.elements = elementsData.filter((el) => el && typeof el.id === "string");
      this.elementsById.clear();
      this.starterIds = [];

      for (const el of this.elements) {
        if (!this.elementsById.has(el.id)) {
          this.elementsById.set(el.id, el);
          if (el.starter) this.starterIds.push(el.id);
        }
      }

      this.recipes = [];
      this.recipeMap.clear();
      for (const rec of recipesData) {
        if (!rec || !Array.isArray(rec.ingredients) || rec.ingredients.length !== 2) continue;
        const [a, b] = rec.ingredients;
        if (!this.elementsById.has(a) || !this.elementsById.has(b) || !this.elementsById.has(rec.result)) {
          continue;
        }
        const key = makeRecipeKey(a, b);
        if (!this.recipeMap.has(key)) {
          this.recipeMap.set(key, rec);
          this.recipes.push({ ...rec, key });
        }
      }
    }

    loadProgress() {
      this.discovered = [];
      this.discoveredSet.clear();
      this.discoveredRecipes.clear();
      this.discoveryLog = [];
      this.recipeOrigin = {};
      this.attempts = 0;
      this.soundEnabled = true;
      this.autoBrew = false;
      this.victoryShown = false;

      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            if (Array.isArray(parsed.discovered)) {
              for (const id of parsed.discovered) {
                if (this.elementsById.has(id) && !this.discoveredSet.has(id)) {
                  this.discoveredSet.add(id);
                  this.discovered.push(id);
                }
              }
            }
            if (Array.isArray(parsed.discoveredRecipes)) {
              for (const key of parsed.discoveredRecipes) {
                if (this.recipeMap.has(key)) {
                  this.discoveredRecipes.add(key);
                  const rec = this.recipeMap.get(key);
                  if (!this.recipeOrigin[rec.result]) {
                    this.recipeOrigin[rec.result] = { a: rec.ingredients[0], b: rec.ingredients[1] };
                  }
                }
              }
            }
            if (Array.isArray(parsed.discoveryLog)) {
              this.discoveryLog = parsed.discoveryLog.slice(0, 40);
            }
            if (parsed.recipeOrigin && typeof parsed.recipeOrigin === "object") {
              for (const [resId, pair] of Object.entries(parsed.recipeOrigin)) {
                if (
                  this.elementsById.has(resId) &&
                  pair &&
                  this.elementsById.has(pair.a) &&
                  this.elementsById.has(pair.b)
                ) {
                  this.recipeOrigin[resId] = { a: pair.a, b: pair.b };
                }
              }
            }
            if (typeof parsed.attempts === "number" && Number.isFinite(parsed.attempts) && parsed.attempts >= 0) {
              this.attempts = Math.floor(parsed.attempts);
            }
            if (typeof parsed.soundEnabled === "boolean") this.soundEnabled = parsed.soundEnabled;
            if (typeof parsed.autoBrew === "boolean") this.autoBrew = parsed.autoBrew;
            if (typeof parsed.victoryShown === "boolean") this.victoryShown = parsed.victoryShown;
          }
        }
      } catch {
        // Gracefully recover from malformed localStorage state.
      }

      // Guarantee starters are always present without duplicates.
      for (const starterId of this.starterIds) {
        if (!this.discoveredSet.has(starterId)) {
          this.discoveredSet.add(starterId);
          this.discovered.unshift(starterId);
        }
      }

      this.saveProgress();
    }

    saveProgress() {
      const payload = {
        discovered: this.discovered,
        discoveredRecipes: Array.from(this.discoveredRecipes),
        discoveryLog: this.discoveryLog.slice(0, 40),
        recipeOrigin: this.recipeOrigin,
        attempts: this.attempts,
        soundEnabled: this.soundEnabled,
        autoBrew: this.autoBrew,
        victoryShown: this.victoryShown,
        updatedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Privacy mode fallback — continue running in memory.
      }
    }

    resetProgress() {
      clearTimeout(this.autoBrewTimer);
      this.slots = [null, null];
      this.discovered = [];
      this.discoveredSet.clear();
      this.discoveredRecipes.clear();
      this.discoveryLog = [];
      this.recipeOrigin = {};
      this.newlyUnlockedIds.clear();
      this.attempts = 0;
      this.victoryShown = false;
      this.hintIndex = 0;
      this.labSearch = "";
      this.dom["search-input"].value = "";

      for (const id of this.starterIds) {
        if (!this.discoveredSet.has(id)) {
          this.discoveredSet.add(id);
          this.discovered.push(id);
        }
      }

      this.saveProgress();
      this.hideHintBanner();
      this.hideResultBanner();
      this.renderAll();
      this.showToast("Workshop reset to the four primal elements.");
      this.audio.playClear();
    }

    switchView(viewName) {
      const valid = ["laboratory", "recipes", "collection", "journal"];
      if (!valid.includes(viewName)) return;
      this.activeView = viewName;

      document.querySelectorAll(".nav-tab").forEach((tab) => {
        const isActive = tab.dataset.view === viewName;
        tab.classList.toggle("is-active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
      });

      valid.forEach((v) => {
        this.dom[`view-${v}`].classList.toggle("is-active", v === viewName);
      });

      if (viewName === "recipes") this.renderRecipeBook();
      if (viewName === "collection") this.renderCollection();
      if (viewName === "journal") this.renderJournal();
    }

    /**
     * Core crafting algorithm: normalize order, check recipe, deduplicate, save, animate.
     */
    combineSelected() {
      const [idA, idB] = this.slots;
      if (!idA || !idB) {
        this.showResultNone("Select two elements to combine.");
        return;
      }

      const elA = this.elementsById.get(idA);
      const elB = this.elementsById.get(idB);
      if (!elA || !elB) {
        this.showResultNone("Invalid element selection detected.");
        this.clearSlots(false);
        return;
      }

      this.attempts += 1;
      const key = makeRecipeKey(idA, idB);
      const recipe = this.recipeMap.get(key);

      this.dom["altar"].classList.remove("is-transmuting", "is-fizzle");
      void this.dom["altar"].offsetWidth;

      if (!recipe) {
        this.dom["altar"].classList.add("is-fizzle");
        this.fx.burst({ color: "#9c876e", count: 18, speed: 2.0, spread: "puff" });
        this.audio.playNoReaction();
        this.discoveryLog.unshift({ type: "none", a: elA.id, b: elB.id, time: Date.now() });
        this.discoveryLog = this.discoveryLog.slice(0, 40);
        this.saveProgress();
        this.showResultNone(`${elA.name} + ${elB.name} did not react.`, elA, elB);
        this.renderStats();
        return;
      }

      const resultEl = this.elementsById.get(recipe.result);
      if (!resultEl) {
        this.showResultNone("Recipe points to an unknown element.");
        return;
      }

      const isNewElement = !this.discoveredSet.has(resultEl.id);
      const isNewRecipe = !this.discoveredRecipes.has(key);

      this.discoveredRecipes.add(key);
      if (!this.recipeOrigin[resultEl.id]) {
        this.recipeOrigin[resultEl.id] = { a: elA.id, b: elB.id };
      }

      this.dom["altar"].classList.add("is-transmuting");
      setTimeout(() => this.dom["altar"].classList.remove("is-transmuting"), 600);

      if (isNewElement) {
        this.discoveredSet.add(resultEl.id);
        this.discovered.push(resultEl.id);
        this.newlyUnlockedIds.add(resultEl.id);
        this.discoveryLog.unshift({ type: "new", a: elA.id, b: elB.id, result: resultEl.id, time: Date.now() });

        this.fx.burst({ color: resultEl.color || "#e6a944", count: 44, speed: 4.5 });
        this.audio.playDiscover();
        this.showResultNew(resultEl, elA, elB);
        this.showToast(`Discovered ${resultEl.name}!`);

        setTimeout(() => {
          this.newlyUnlockedIds.delete(resultEl.id);
          this.renderInventory();
        }, 4500);
      } else {
        this.pulsingId = resultEl.id;
        this.discoveryLog.unshift({ type: "known", a: elA.id, b: elB.id, result: resultEl.id, time: Date.now() });
        this.fx.burst({ color: "#d9a952", count: 18, speed: 2.4 });
        this.audio.playAlreadyKnown();
        this.showResultKnown(resultEl, elA, elB, isNewRecipe);

        setTimeout(() => {
          this.pulsingId = null;
          this.renderInventory();
        }, 800);
      }

      this.discoveryLog = this.discoveryLog.slice(0, 40);
      this.saveProgress();
      this.renderAll();

      if (this.discoveredSet.size === this.elements.length && !this.victoryShown) {
        this.victoryShown = true;
        this.saveProgress();
        setTimeout(() => this.openVictoryModal(), 650);
      }
    }

    selectElement(elementId, targetSlot = null) {
      if (!this.elementsById.has(elementId) || !this.discoveredSet.has(elementId)) return;

      let slotIdx = targetSlot;
      if (slotIdx === null || (slotIdx !== 0 && slotIdx !== 1)) {
        if (!this.slots[0]) slotIdx = 0;
        else if (!this.slots[1]) slotIdx = 1;
        else slotIdx = 1;
      }

      this.slots[slotIdx] = elementId;
      this.audio.playSelect(slotIdx);
      this.renderSlots();
      this.renderInventory();

      if (this.autoBrew && this.slots[0] && this.slots[1]) {
        clearTimeout(this.autoBrewTimer);
        this.autoBrewTimer = setTimeout(() => {
          if (this.slots[0] && this.slots[1]) this.combineSelected();
        }, 240);
      }
    }

    clearSlot(index) {
      if (this.slots[index] === null) return;
      clearTimeout(this.autoBrewTimer);
      this.slots[index] = null;
      this.audio.playClear();
      this.renderSlots();
      this.renderInventory();
    }

    clearSlots(playSound = true) {
      clearTimeout(this.autoBrewTimer);
      this.slots = [null, null];
      if (playSound) this.audio.playClear();
      this.renderSlots();
      this.renderInventory();
    }

    loadPairIntoLab(idA, idB) {
      if (!this.discoveredSet.has(idA) || !this.discoveredSet.has(idB)) return;
      clearTimeout(this.autoBrewTimer);
      this.slots = [idA, idB];
      this.switchView("laboratory");
      this.renderSlots();
      this.renderInventory();
      this.audio.playSelect(0);
    }

    getCraftableHints() {
      const hints = [];
      const seen = new Set();
      for (const rec of this.recipes) {
        const [a, b] = rec.ingredients;
        if (this.discoveredSet.has(a) && this.discoveredSet.has(b) && !this.discoveredSet.has(rec.result)) {
          if (!seen.has(rec.result)) {
            seen.add(rec.result);
            hints.push(rec);
          }
        }
      }
      return hints;
    }

    showNextHint() {
      const hints = this.getCraftableHints();
      if (hints.length === 0) {
        this.dom["hint-text"].textContent =
          this.discoveredSet.size === this.elements.length
            ? "Every element in the grimoire has been discovered!"
            : "No more craftable hints remain.";
      } else {
        const hint = hints[this.hintIndex % hints.length];
        this.hintIndex += 1;
        const firstEl = this.elementsById.get(hint.ingredients[0]);
        this.dom["hint-text"].innerHTML =
          `<em>${escapeHtml(hint.hint)}</em> Try starting with <strong>${escapeHtml(firstEl.name)}</strong>.`;
      }
      this.dom["hint-banner"].classList.remove("hidden");
    }

    hideHintBanner() {
      this.dom["hint-banner"].classList.add("hidden");
    }

    hideResultBanner() {
      this.dom["result-card"].classList.add("hidden");
    }

    showResultNew(resultEl, elA, elB) {
      const card = this.dom["result-card"];
      card.className = "result-banner result-banner--new";
      card.innerHTML = `
        <div class="result-banner__icon">${renderElementMedia(resultEl, "", "")}</div>
        <div class="result-banner__text">
          <span class="result-banner__tag">✦ New Discovery</span>
          <span class="result-banner__title">${escapeHtml(resultEl.name)}</span>
          <small> (${escapeHtml(elA.name)} + ${escapeHtml(elB.name)})</small>
        </div>
      `;
    }

    showResultKnown(resultEl, elA, elB, isNewRecipe) {
      const card = this.dom["result-card"];
      card.className = "result-banner result-banner--known";
      card.innerHTML = `
        <div class="result-banner__icon">${renderElementMedia(resultEl, "", "")}</div>
        <div class="result-banner__text">
          <span class="result-banner__tag">${isNewRecipe ? "★ Alternate Formula" : "Already Discovered"}</span>
          <span class="result-banner__title">${escapeHtml(resultEl.name)}</span>
          <small> (${escapeHtml(elA.name)} + ${escapeHtml(elB.name)})</small>
        </div>
      `;
    }

    showResultNone(message) {
      const card = this.dom["result-card"];
      card.className = "result-banner result-banner--none";
      card.innerHTML = `
        <div class="result-banner__icon"><span>💨</span></div>
        <div class="result-banner__text">
          <span class="result-banner__tag">No Reaction</span>
          <span class="result-banner__title">${escapeHtml(message)}</span>
        </div>
      `;
    }

    renderAll() {
      this.renderStats();
      this.renderSlots();
      this.renderInventory();
      this.renderRecentDiscoveries();
      if (this.activeView === "recipes") this.renderRecipeBook();
      if (this.activeView === "collection") this.renderCollection();
      if (this.activeView === "journal") this.renderJournal();
      this.dom["toggle-sound"].checked = this.soundEnabled;
      this.dom["toggle-autobrew"].checked = this.autoBrew;
    }

    renderStats() {
      const found = this.discoveredSet.size;
      const total = this.elements.length;
      this.dom["elements-count"].textContent = String(found);
      this.dom["progress-badge"].textContent = `${found} / ${total}`;
      this.dom["settings-progress-text"].textContent = `${found} / ${total} elements discovered`;
    }

    renderSlots() {
      const configs = [
        { idx: 0, elBtn: this.dom["slot-a"], content: this.dom["slot-a-content"] },
        { idx: 1, elBtn: this.dom["slot-b"], content: this.dom["slot-b-content"] },
      ];

      for (const cfg of configs) {
        const id = this.slots[cfg.idx];
        const item = id ? this.elementsById.get(id) : null;
        if (item) {
          cfg.elBtn.classList.add("is-filled");
          cfg.elBtn.setAttribute("aria-label", `Slot ${cfg.idx + 1}: ${item.name}. Click to remove.`);
          cfg.content.innerHTML = `
            ${renderElementMedia(item, "slot__art", "slot__emoji")}
            <span class="slot__name">${escapeHtml(item.name)}</span>
            <span class="slot__remove-hint">Click to remove</span>
          `;
        } else {
          cfg.elBtn.classList.remove("is-filled");
          cfg.elBtn.setAttribute("aria-label", `Ingredient slot ${cfg.idx + 1}. Click or drop an element.`);
          cfg.content.innerHTML = `<span class="slot__plus" aria-hidden="true">+</span>`;
        }
      }

      const both = Boolean(this.slots[0] && this.slots[1]);
      const any = Boolean(this.slots[0] || this.slots[1]);
      this.dom["btn-combine"].disabled = !both;
      this.dom["btn-clear"].disabled = !any;
    }

    renderInventory() {
      const query = this.labSearch.trim().toLowerCase();
      let list = this.discovered.map((id) => this.elementsById.get(id)).filter(Boolean);

      if (query) {
        list = list.filter(
          (el) => el.name.toLowerCase().includes(query) || el.category.toLowerCase().includes(query)
        );
      }

      if (list.length === 0) {
        this.dom["elements-grid"].innerHTML = "";
        this.dom["empty-filter"].classList.remove("hidden");
        return;
      }

      this.dom["empty-filter"].classList.add("hidden");

      const cardsHtml = list
        .map((el) => {
          const inA = this.slots[0] === el.id;
          const inB = this.slots[1] === el.id;
          const badge = inA && inB ? "1&2" : inA ? "1" : inB ? "2" : "";
          const cls = [
            "element-card",
            inA || inB ? "is-selected" : "",
            this.newlyUnlockedIds.has(el.id) ? "is-newly-unlocked" : "",
            this.pulsingId === el.id ? "is-pulse" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return `
            <button
              type="button"
              class="${cls}"
              draggable="true"
              data-element-id="${escapeHtml(el.id)}"
              title="${escapeHtml(el.name)} — ${escapeHtml(el.description)}"
              role="listitem"
            >
              ${this.newlyUnlockedIds.has(el.id) ? '<span class="element-card__new-dot"></span>' : ""}
              ${badge ? `<span class="element-card__slot-badge">${badge}</span>` : ""}
              <div class="element-card__media">
                ${renderElementMedia(el, "element-card__art", "element-card__emoji")}
              </div>
              <span class="element-card__name">${escapeHtml(el.name)}</span>
            </button>
          `;
        })
        .join("");

      // Match the reference image: pad with dashed "+" placeholders up to a full 4x3 grid (12) when not searching
      let placeholdersHtml = "";
      if (!query) {
        const minSlots = 12;
        const targetCount = list.length < minSlots ? minSlots : Math.ceil(list.length / 4) * 4;
        const emptyCount = targetCount - list.length;
        for (let i = 0; i < emptyCount; i++) {
          placeholdersHtml += `<div class="element-slot-empty" aria-hidden="true">+</div>`;
        }
      }

      this.dom["elements-grid"].innerHTML = cardsHtml + placeholdersHtml;
    }

    renderRecentDiscoveries() {
      const nonStarters = this.discovered.filter((id) => !this.starterIds.includes(id));
      const recent = nonStarters.slice(-5).reverse();

      if (recent.length === 0) {
        this.dom["recent-list"].innerHTML =
          '<p class="recent-empty">Combine two elements to record your first discovery.</p>';
        return;
      }

      this.dom["recent-list"].innerHTML = recent
        .map((id) => {
          const el = this.elementsById.get(id);
          if (!el) return "";
          const origin = this.recipeOrigin[id];
          const formulaText =
            origin && this.elementsById.get(origin.a) && this.elementsById.get(origin.b)
              ? `${this.elementsById.get(origin.a).name} + ${this.elementsById.get(origin.b).name}`
              : `Tier ${el.tier}`;
          const loadAttrs = origin
            ? `data-load-pair="${escapeHtml(origin.a)}|${escapeHtml(origin.b)}"`
            : `data-recent-id="${escapeHtml(el.id)}"`;

          return `
            <button type="button" class="recent-row" ${loadAttrs} title="Load ${escapeHtml(el.name)} into the chamber">
              <span class="recent-row__icon">${renderElementMedia(el, "", "")}</span>
              <span class="recent-row__name">${escapeHtml(el.name)}</span>
              <span class="recent-row__formula">${escapeHtml(formulaText)}</span>
            </button>
          `;
        })
        .join("");
    }

    renderRecipeBook() {
      this.dom["recipes-subtitle"].textContent =
        `${this.discoveredRecipes.size} / ${this.recipes.length} formulas recorded in your ledger`;

      document.querySelectorAll("[data-recipe-filter]").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.recipeFilter === this.recipeFilter);
      });

      const body = this.dom["recipes-body"];
      if (this.recipeFilter === "discovered") {
        const known = Array.from(this.discoveredRecipes)
          .map((key) => this.recipeMap.get(key))
          .filter(Boolean);

        if (known.length === 0) {
          body.innerHTML = '<p class="empty-note">No formulas discovered yet. Return to the Laboratory and begin experimenting!</p>';
          return;
        }

        body.innerHTML = `
          <div class="ledger-grid">
            ${known
              .map((rec) => {
                const a = this.elementsById.get(rec.ingredients[0]);
                const b = this.elementsById.get(rec.ingredients[1]);
                const r = this.elementsById.get(rec.result);
                return `
                  <div class="ledger-row">
                    <div class="ledger-formula">
                      <span>${escapeHtml(a.name)}</span>
                      <span class="ledger-op">+</span>
                      <span>${escapeHtml(b.name)}</span>
                      <span class="ledger-op">=</span>
                      <span class="ledger-result">${escapeHtml(r.name)}</span>
                    </div>
                    <button type="button" class="mini-ink-btn" data-load-pair="${escapeHtml(a.id)}|${escapeHtml(b.id)}">Load</button>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      } else {
        const hints = this.getCraftableHints();
        if (hints.length === 0) {
          body.innerHTML = '<p class="empty-note">All craftable formulas have been unveiled!</p>';
          return;
        }

        body.innerHTML = `
          <div class="ledger-grid">
            ${hints
              .slice(0, 12)
              .map((hint) => {
                const first = this.elementsById.get(hint.ingredients[0]);
                return `
                  <div class="hint-ledger-card">
                    <div>
                      <p><em>${escapeHtml(hint.hint)}</em></p>
                      <small>Starts with <strong>${escapeHtml(first.name)}</strong></small>
                    </div>
                    <button type="button" class="mini-ink-btn" data-send-el="${escapeHtml(first.id)}">Place</button>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      }
    }

    renderCategoryFilters() {
      const cats = ["all", ...new Set(this.elements.map((e) => e.category))];
      this.dom["filter-pills"].innerHTML = cats
        .map((cat) => {
          const meta = CATEGORY_META[cat] || { label: cat };
          const active = cat === this.collectionCategory ? "is-active" : "";
          return `<button type="button" class="filter-pill ${active}" data-category="${escapeHtml(cat)}">${escapeHtml(meta.label)}</button>`;
        })
        .join("");
    }

    renderCollection() {
      this.dom["collection-subtitle"].textContent =
        `${this.discoveredSet.size} / ${this.elements.length} elements discovered`;

      const query = this.collectionSearch.trim().toLowerCase();
      let list = [...this.elements];

      if (this.collectionCategory !== "all") {
        list = list.filter((el) => el.category === this.collectionCategory);
      }

      if (query) {
        list = list.filter((el) => {
          const unlocked = this.discoveredSet.has(el.id);
          return unlocked
            ? el.name.toLowerCase().includes(query) || el.category.toLowerCase().includes(query)
            : el.category.toLowerCase().includes(query);
        });
      }

      if (this.collectionSort === "alpha") {
        list.sort((a, b) => a.name.localeCompare(b.name));
      } else if (this.collectionSort === "category") {
        list.sort((a, b) => a.category.localeCompare(b.category) || a.tier - b.tier);
      } else if (this.collectionSort === "discovered") {
        list.sort((a, b) => Number(this.discoveredSet.has(b.id)) - Number(this.discoveredSet.has(a.id)) || a.tier - b.tier);
      } else {
        list.sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
      }

      this.dom["collection-grid"].innerHTML = list
        .map((el) => {
          const unlocked = this.discoveredSet.has(el.id);
          if (unlocked) {
            return `
              <button type="button" class="collection-card" data-send-el="${escapeHtml(el.id)}" title="${escapeHtml(el.description)}">
                <div class="collection-card__art">${renderElementMedia(el, "", "")}</div>
                <span class="collection-card__name">${escapeHtml(el.name)}</span>
                <span class="collection-card__meta">Tier ${el.tier} · ${escapeHtml(el.category)}</span>
              </button>
            `;
          }
          return `
            <div class="collection-card collection-card--locked" title="Undiscovered ${escapeHtml(el.category)} element">
              <div class="collection-card__art"><span class="collection-card__mystery">?</span></div>
              <span class="collection-card__name">Undiscovered</span>
              <span class="collection-card__meta">Tier ${el.tier} · ${escapeHtml(el.category)}</span>
            </div>
          `;
        })
        .join("");
    }

    renderJournal() {
      const found = this.discoveredSet.size;
      const total = this.elements.length;
      const pct = total ? Math.round((found / total) * 100) : 0;
      const cats = [...new Set(this.elements.map((e) => e.category))];

      const masteryHtml = cats
        .map((cat) => {
          const meta = CATEGORY_META[cat] || { label: cat };
          const cTotal = this.elements.filter((e) => e.category === cat).length;
          const cFound = this.elements.filter((e) => e.category === cat && this.discoveredSet.has(e.id)).length;
          const cPct = cTotal ? Math.round((cFound / cTotal) * 100) : 0;
          return `
            <div class="mastery-card">
              <div class="mastery-card__top">
                <span>${escapeHtml(meta.label)}</span>
                <span>${cFound} / ${cTotal}</span>
              </div>
              <div class="ink-bar"><div class="ink-bar__fill" style="width:${cPct}%"></div></div>
            </div>
          `;
        })
        .join("");

      const logHtml =
        this.discoveryLog.length === 0
          ? '<p class="empty-note">Your chronicle is blank. Perform an experiment in the Laboratory to begin writing history.</p>'
          : `<div class="log-list">
              ${this.discoveryLog
                .slice(0, 18)
                .map((entry) => {
                  const a = this.elementsById.get(entry.a);
                  const b = this.elementsById.get(entry.b);
                  const r = entry.result ? this.elementsById.get(entry.result) : null;
                  if (!a || !b) return "";
                  const cls = entry.type === "new" ? "log-item--new" : entry.type === "none" ? "log-item--none" : "";
                  const label =
                    entry.type === "new" && r
                      ? `<strong>${escapeHtml(a.name)} + ${escapeHtml(b.name)} = ${escapeHtml(r.name)}</strong> (New!)`
                      : entry.type === "known" && r
                        ? `${escapeHtml(a.name)} + ${escapeHtml(b.name)} = ${escapeHtml(r.name)} (Known)`
                        : `${escapeHtml(a.name)} + ${escapeHtml(b.name)} → No reaction`;
                  const when = entry.time
                    ? new Date(entry.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                    : "";
                  return `<div class="log-item ${cls}"><span>${label}</span><small>${escapeHtml(when)}</small></div>`;
                })
                .join("")}
            </div>`;

      this.dom["journal-body"].innerHTML = `
        <div class="journal-stats">
          <div class="stat-plaque"><span class="stat-plaque__value">${found} / ${total}</span><span class="stat-plaque__label">Elements</span></div>
          <div class="stat-plaque"><span class="stat-plaque__value">${this.discoveredRecipes.size} / ${this.recipes.length}</span><span class="stat-plaque__label">Formulas</span></div>
          <div class="stat-plaque"><span class="stat-plaque__value">${this.attempts}</span><span class="stat-plaque__label">Attempts</span></div>
          <div class="stat-plaque"><span class="stat-plaque__value">${pct}%</span><span class="stat-plaque__label">Mastery</span></div>
        </div>
        <h3 class="journal-section-title">Category Mastery</h3>
        <div class="mastery-grid">${masteryHtml}</div>
        <h3 class="journal-section-title">Recent Experiments</h3>
        ${logHtml}
      `;
    }

    openVictoryModal() {
      this.audio.playVictory();
      this.fx.burst({ color: "#f2cf84", count: 65, speed: 5.2 });
      this.dom["victory-stats"].innerHTML =
        `You discovered all <strong>${this.elements.length} elements</strong> and recorded <strong>${this.discoveredRecipes.size} formulas</strong> across <strong>${this.attempts} attempts</strong>.`;
      this.dom["victory-modal"].classList.remove("hidden");
    }

    closeModal(id) {
      const el = document.getElementById(id);
      if (el) el.classList.add("hidden");
    }

    showToast(message) {
      const el = document.createElement("div");
      el.className = "toast";
      el.textContent = message;
      this.dom["toast-region"].appendChild(el);
      setTimeout(() => el.remove(), 2650);
    }

    bindEvents() {
      // Navigation tabs
      document.querySelectorAll(".nav-tab").forEach((tab) => {
        tab.addEventListener("click", () => this.switchView(tab.dataset.view));
      });
      document.querySelectorAll("[data-view-target]").forEach((el) => {
        el.addEventListener("click", () => this.switchView(el.dataset.viewTarget));
      });

      // Lab buttons
      this.dom["slot-a"].addEventListener("click", () => this.clearSlot(0));
      this.dom["slot-b"].addEventListener("click", () => this.clearSlot(1));
      this.dom["btn-combine"].addEventListener("click", () => this.combineSelected());
      this.dom["btn-clear"].addEventListener("click", () => this.clearSlots());
      this.dom["btn-hint"].addEventListener("click", () => this.showNextHint());
      this.dom["btn-hint-next"].addEventListener("click", () => this.showNextHint());
      this.dom["btn-hint-close"].addEventListener("click", () => this.hideHintBanner());

      // Toggle quick search in Your Elements plaque
      this.dom["btn-toggle-search"].addEventListener("click", () => {
        const hidden = this.dom["quick-search-wrap"].classList.toggle("hidden");
        this.dom["btn-toggle-search"].setAttribute("aria-expanded", String(!hidden));
        if (!hidden) this.dom["search-input"].focus();
      });

      this.dom["search-input"].addEventListener("input", (e) => {
        this.labSearch = e.target.value;
        this.renderInventory();
      });

      // Drag and drop on slots & chamber
      [
        { el: this.dom["slot-a"], idx: 0 },
        { el: this.dom["slot-b"], idx: 1 },
      ].forEach(({ el, idx }) => {
        el.addEventListener("dragover", (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          el.classList.add("is-dragover");
        });
        el.addEventListener("dragleave", () => el.classList.remove("is-dragover"));
        el.addEventListener("drop", (e) => {
          e.preventDefault();
          el.classList.remove("is-dragover");
          const id = e.dataTransfer.getData("text/plain");
          if (id) this.selectElement(id, idx);
        });
      });

      this.dom["altar"].addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      });
      this.dom["altar"].addEventListener("drop", (e) => {
        if (e.target.closest(".slot")) return;
        e.preventDefault();
        const id = e.dataTransfer.getData("text/plain");
        if (id) this.selectElement(id);
      });

      // Element grid click & drag
      this.dom["elements-grid"].addEventListener("click", (e) => {
        const card = e.target.closest("[data-element-id]");
        if (!card) return;
        this.selectElement(card.dataset.elementId);
      });
      this.dom["elements-grid"].addEventListener("dragstart", (e) => {
        const card = e.target.closest("[data-element-id]");
        if (!card) return;
        e.dataTransfer.setData("text/plain", card.dataset.elementId);
        e.dataTransfer.effectAllowed = "copy";
      });

      // Recent Discoveries click
      this.dom["recent-list"].addEventListener("click", (e) => {
        const pairBtn = e.target.closest("[data-load-pair]");
        if (pairBtn) {
          const [a, b] = pairBtn.dataset.loadPair.split("|");
          this.loadPairIntoLab(a, b);
          return;
        }
        const elBtn = e.target.closest("[data-recent-id]");
        if (elBtn) this.selectElement(elBtn.dataset.recentId);
      });

      // Recipe Book interactions
      document.querySelectorAll("[data-recipe-filter]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.recipeFilter = btn.dataset.recipeFilter;
          this.renderRecipeBook();
        });
      });

      this.dom["recipes-body"].addEventListener("click", (e) => {
        const pairBtn = e.target.closest("[data-load-pair]");
        if (pairBtn) {
          const [a, b] = pairBtn.dataset.loadPair.split("|");
          this.loadPairIntoLab(a, b);
          return;
        }
        const sendBtn = e.target.closest("[data-send-el]");
        if (sendBtn) {
          this.clearSlots(false);
          this.selectElement(sendBtn.dataset.sendEl, 0);
          this.switchView("laboratory");
        }
      });

      // Collection interactions
      this.dom["filter-pills"].addEventListener("click", (e) => {
        const pill = e.target.closest("[data-category]");
        if (!pill) return;
        this.collectionCategory = pill.dataset.category;
        this.renderCategoryFilters();
        this.renderCollection();
      });
      this.dom["collection-search"].addEventListener("input", (e) => {
        this.collectionSearch = e.target.value;
        this.renderCollection();
      });
      this.dom["collection-sort"].addEventListener("change", (e) => {
        this.collectionSort = e.target.value;
        this.renderCollection();
      });
      this.dom["collection-grid"].addEventListener("click", (e) => {
        const card = e.target.closest("[data-send-el]");
        if (!card) return;
        this.selectElement(card.dataset.sendEl);
        this.switchView("laboratory");
      });

      // Settings & modals
      this.dom["btn-settings"].addEventListener("click", () => {
        this.dom["settings-modal"].classList.remove("hidden");
      });
      this.dom["toggle-sound"].addEventListener("change", (e) => {
        this.soundEnabled = e.target.checked;
        this.audio.setEnabled(this.soundEnabled);
        this.saveProgress();
        if (this.soundEnabled) this.audio.playSelect(0);
      });
      this.dom["toggle-autobrew"].addEventListener("change", (e) => {
        this.autoBrew = e.target.checked;
        this.saveProgress();
        if (this.autoBrew && this.slots[0] && this.slots[1]) this.combineSelected();
      });
      this.dom["btn-reset"].addEventListener("click", () => {
        this.closeModal("settings-modal");
        this.dom["reset-modal"].classList.remove("hidden");
      });
      this.dom["btn-confirm-reset"].addEventListener("click", () => {
        this.closeModal("reset-modal");
        this.resetProgress();
      });
      this.dom["btn-victory-reset"].addEventListener("click", () => {
        this.closeModal("victory-modal");
        this.resetProgress();
      });

      document.querySelectorAll("[data-close-modal]").forEach((btn) => {
        btn.addEventListener("click", () => this.closeModal(btn.dataset.closeModal));
      });
      document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
        backdrop.addEventListener("click", (e) => {
          if (e.target === backdrop) backdrop.classList.add("hidden");
        });
      });

      // Keyboard shortcuts
      document.addEventListener("keydown", (e) => {
        const inInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
        if (e.key === "Escape") {
          const openModal = document.querySelector(".modal-backdrop:not(.hidden)");
          if (openModal) openModal.classList.add("hidden");
          else if (this.activeView !== "laboratory") this.switchView("laboratory");
          else this.clearSlots();
          return;
        }
        if (inInput || document.querySelector(".modal-backdrop:not(.hidden)")) return;

        if (e.key === "1") this.switchView("laboratory");
        else if (e.key === "2") this.switchView("recipes");
        else if (e.key === "3") this.switchView("collection");
        else if (e.key === "4") this.switchView("journal");
        else if (e.key.toLowerCase() === "h") {
          this.switchView("laboratory");
          this.showNextHint();
        } else if ((e.key === "Enter" || e.key === " ") && this.activeView === "laboratory" && this.slots[0] && this.slots[1]) {
          if (document.activeElement === document.body || document.activeElement === this.dom["btn-combine"]) {
            e.preventDefault();
            this.combineSelected();
          }
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const game = new AlchemistGame();
    window.alchemistGame = game;
    game.init();
  });
})();
