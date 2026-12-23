/**
 * The Alchemist — Core Crafting Engine, Data Loader, Persistence & UI Controller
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
 * 7. Repeat until all elements are discovered (or forever!).
 */
(function () {
  "use strict";

  const STORAGE_KEY = "the-alchemist.progress.v1";

  const CATEGORY_META = {
    all: { label: "All", icon: "✦" },
    base: { label: "Base", icon: "◈" },
    matter: { label: "Matter", icon: "🪨" },
    weather: { label: "Weather", icon: "☁️" },
    nature: { label: "Nature", icon: "🌱" },
    life: { label: "Life", icon: "🧬" },
    craft: { label: "Craft", icon: "⚙️" },
    arcane: { label: "Arcane", icon: "✨" },
  };

  /**
   * Pure helper: normalize two ingredient IDs so order never matters.
   */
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

    burst({ color = "#f0cf8e", count = 34, speed = 4.2, spread = "radial" } = {}) {
      this.resize();
      const cx = this.width / 2;
      const cy = this.height * 0.44;

      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const mag = (spread === "puff" ? 0.6 : 1.1) + Math.random() * speed;
        this.particles.push({
          x: cx + (Math.random() - 0.5) * 14,
          y: cy + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - (spread === "puff" ? 1.1 : 0.4),
          size: spread === "puff" ? 3 + Math.random() * 5 : 2 + Math.random() * 3.8,
          alpha: 1,
          decay: 0.015 + Math.random() * 0.018,
          color: i % 4 === 0 ? "#fff6dc" : color,
          gravity: spread === "puff" ? -0.04 : 0.055,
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
          this.ctx.shadowBlur = 10;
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

      // Player state (persisted to localStorage)
      this.discovered = []; // ordered unique element IDs
      this.discoveredSet = new Set();
      this.discoveredRecipes = new Set(); // normalized keys "a+b"
      this.attempts = 0;
      this.soundEnabled = true;
      this.autoBrew = false;
      this.victoryShown = false;

      // Transient UI state
      this.slots = [null, null];
      this.activeCategory = "all";
      this.searchQuery = "";
      this.sortMode = "discovered";
      this.activeJournalTab = "recipes";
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
        "progress-count",
        "progress-bar",
        "progress-fill",
        "btn-hint",
        "btn-journal",
        "btn-sound",
        "btn-reset",
        "toggle-autobrew",
        "altar",
        "fx-canvas",
        "slot-a",
        "slot-b",
        "slot-a-content",
        "slot-b-content",
        "btn-combine",
        "btn-swap",
        "btn-clear",
        "result-card",
        "hint-banner",
        "hint-text",
        "btn-hint-next",
        "btn-hint-close",
        "attempts-meta",
        "recent-list",
        "inventory-showing",
        "search-input",
        "sort-select",
        "filter-pills",
        "elements-grid",
        "empty-filter",
        "btn-clear-filter",
        "journal-modal",
        "journal-subtitle",
        "journal-body",
        "reset-modal",
        "btn-confirm-reset",
        "victory-modal",
        "victory-stats",
        "btn-victory-reset",
        "toast-region",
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

    /**
     * Load canonical JSON files via fetch; fall back to window.__ALCHEMIST_FALLBACK_DATA__
     * only if opened directly via file:// where browsers block JSON fetch requests.
     */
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
          if (el.starter) {
            this.starterIds.push(el.id);
          }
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
                }
              }
            }
            if (typeof parsed.attempts === "number" && Number.isFinite(parsed.attempts) && parsed.attempts >= 0) {
              this.attempts = Math.floor(parsed.attempts);
            }
            if (typeof parsed.soundEnabled === "boolean") {
              this.soundEnabled = parsed.soundEnabled;
            }
            if (typeof parsed.autoBrew === "boolean") {
              this.autoBrew = parsed.autoBrew;
            }
            if (typeof parsed.victoryShown === "boolean") {
              this.victoryShown = parsed.victoryShown;
            }
          }
        }
      } catch {
        // Gracefully ignore malformed localStorage state and rebuild defaults.
      }

      // Always guarantee initial starter elements are present with zero duplicates.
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
        attempts: this.attempts,
        soundEnabled: this.soundEnabled,
        autoBrew: this.autoBrew,
        victoryShown: this.victoryShown,
        updatedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Storage quota or privacy mode fallback — game keeps running in memory.
      }
    }

    resetProgress() {
      this.slots = [null, null];
      this.discovered = [];
      this.discoveredSet.clear();
      this.discoveredRecipes.clear();
      this.newlyUnlockedIds.clear();
      this.attempts = 0;
      this.victoryShown = false;
      this.hintIndex = 0;
      this.activeCategory = "all";
      this.searchQuery = "";
      this.dom["search-input"].value = "";

      for (const id of this.starterIds) {
        if (!this.discoveredSet.has(id)) {
          this.discoveredSet.add(id);
          this.discovered.push(id);
        }
      }

      this.saveProgress();
      this.hideHintBanner();
      this.renderCategoryFilters();
      this.renderIdleResult();
      this.renderAll();
      this.showToast("Progress reset — back to the four primal elements.");
      this.audio.playClear();
    }

    /**
     * Core crafting step: check unordered combination, deduplicate, persist, and give feedback.
     */
    combineSelected() {
      const [idA, idB] = this.slots;
      if (!idA || !idB) {
        this.showResultNone("Select two elements before transmuting.");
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

      // Brief crucible animation pulse
      this.dom["altar"].classList.remove("is-transmuting", "is-fizzle");
      void this.dom["altar"].offsetWidth;

      if (!recipe) {
        this.dom["altar"].classList.add("is-fizzle");
        this.fx.burst({ color: "#8c7d6b", count: 16, speed: 1.8, spread: "puff" });
        this.audio.playNoReaction();
        this.saveProgress();
        this.showResultNone(
          `${elA.name} and ${elB.name} did not react. Try a different combination!`,
          elA,
          elB
        );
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
      this.dom["altar"].classList.add("is-transmuting");
      setTimeout(() => this.dom["altar"].classList.remove("is-transmuting"), 550);

      if (isNewElement) {
        this.discoveredSet.add(resultEl.id);
        this.discovered.push(resultEl.id);
        this.newlyUnlockedIds.add(resultEl.id);

        this.fx.burst({ color: resultEl.color || "#f0cf8e", count: 44, speed: 4.8 });
        this.audio.playDiscover();
        this.showResultNew(resultEl, elA, elB);
        this.showToast(`Discovered ${resultEl.icon} ${resultEl.name}!`);

        // Clear newly unlocked glow marker after a few seconds
        setTimeout(() => {
          this.newlyUnlockedIds.delete(resultEl.id);
          this.renderInventory();
        }, 5000);
      } else {
        this.pulsingId = resultEl.id;
        this.fx.burst({ color: "#fbbf24", count: 20, speed: 2.6 });
        this.audio.playAlreadyKnown();
        this.showResultKnown(resultEl, elA, elB, isNewRecipe);

        setTimeout(() => {
          this.pulsingId = null;
          this.renderInventory();
        }, 850);
      }

      this.saveProgress();
      this.renderAll();

      // Check Magnum Opus completion
      if (this.discoveredSet.size === this.elements.length && !this.victoryShown) {
        this.victoryShown = true;
        this.saveProgress();
        setTimeout(() => this.openVictoryModal(), 650);
      }
    }

    selectElement(elementId, targetSlot = null) {
      if (!this.elementsById.has(elementId) || !this.discoveredSet.has(elementId)) {
        return;
      }

      let slotIdx = targetSlot;
      if (slotIdx === null || (slotIdx !== 0 && slotIdx !== 1)) {
        if (!this.slots[0]) {
          slotIdx = 0;
        } else if (!this.slots[1]) {
          slotIdx = 1;
        } else {
          // Both slots filled: roll forward cleanly so players can keep experimenting rapidly
          slotIdx = 1;
        }
      }

      this.slots[slotIdx] = elementId;
      this.audio.playSelect(slotIdx);
      this.renderSlots();
      this.renderInventory();

      if (this.autoBrew && this.slots[0] && this.slots[1]) {
        clearTimeout(this.autoBrewTimer);
        this.autoBrewTimer = setTimeout(() => {
          if (this.slots[0] && this.slots[1]) {
            this.combineSelected();
          }
        }, 230);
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

    swapSlots() {
      if (!this.slots[0] && !this.slots[1]) return;
      this.slots = [this.slots[1], this.slots[0]];
      this.audio.playSelect(0);
      this.renderSlots();
      this.renderInventory();
    }

    loadPairIntoCrucible(idA, idB, shouldCloseJournal = false) {
      if (!this.discoveredSet.has(idA) || !this.discoveredSet.has(idB)) return;
      clearTimeout(this.autoBrewTimer);
      this.slots = [idA, idB];
      this.renderSlots();
      this.renderInventory();
      if (shouldCloseJournal) {
        this.closeModal("journal-modal");
      }
      this.audio.playSelect(0);
    }

    getCraftableHints() {
      const hints = [];
      const seenResults = new Set();

      for (const rec of this.recipes) {
        const [a, b] = rec.ingredients;
        if (this.discoveredSet.has(a) && this.discoveredSet.has(b) && !this.discoveredSet.has(rec.result)) {
          if (!seenResults.has(rec.result)) {
            seenResults.add(rec.result);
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
            ? "You have discovered every single element in the grimoire!"
            : "Every currently reachable element has been discovered.";
        this.dom["hint-banner"].classList.remove("hidden");
        return;
      }

      const hint = hints[this.hintIndex % hints.length];
      this.hintIndex += 1;
      const firstEl = this.elementsById.get(hint.ingredients[0]);
      this.dom["hint-text"].innerHTML =
        `${escapeHtml(hint.hint)} <em>(Try starting with <strong>${escapeHtml(firstEl.icon)} ${escapeHtml(firstEl.name)}</strong>.)</em>`;
      this.dom["hint-banner"].classList.remove("hidden");
    }

    hideHintBanner() {
      this.dom["hint-banner"].classList.add("hidden");
    }

    renderAll() {
      this.renderStats();
      this.renderSlots();
      this.renderInventory();
      this.renderRecentDiscoveries();
      this.dom["btn-sound"].setAttribute("aria-pressed", String(this.soundEnabled));
      this.dom["toggle-autobrew"].checked = this.autoBrew;
    }

    renderStats() {
      const found = this.discoveredSet.size;
      const total = this.elements.length;
      const pct = total > 0 ? Math.round((found / total) * 100) : 0;

      this.dom["progress-count"].textContent = `${found} / ${total}`;
      this.dom["progress-fill"].style.width = `${pct}%`;
      this.dom["progress-bar"].setAttribute("aria-valuenow", String(pct));
      this.dom["attempts-meta"].textContent = `${this.attempts} ${this.attempts === 1 ? "attempt" : "attempts"}`;
    }

    renderSlots() {
      const slotConfigs = [
        { idx: 0, btn: this.dom["slot-a"], content: this.dom["slot-a-content"], label: "First Element" },
        { idx: 1, btn: this.dom["slot-b"], content: this.dom["slot-b-content"], label: "Second Element" },
      ];

      for (const cfg of slotConfigs) {
        const id = this.slots[cfg.idx];
        const el = id ? this.elementsById.get(id) : null;

        if (el) {
          cfg.btn.classList.add("is-filled");
          cfg.btn.style.setProperty("--slot-color", el.color || "#d4ab63");
          cfg.btn.setAttribute("aria-label", `Slot ${cfg.idx + 1}: ${el.name}. Click to remove.`);
          cfg.content.innerHTML = `
            <span class="slot__icon" aria-hidden="true">${escapeHtml(el.icon)}</span>
            <span class="slot__name">${escapeHtml(el.name)}</span>
            <span class="slot__remove-hint">Click to remove</span>
          `;
        } else {
          cfg.btn.classList.remove("is-filled");
          cfg.btn.style.removeProperty("--slot-color");
          cfg.btn.setAttribute("aria-label", `Slot ${cfg.idx + 1} empty. Drop or click an element.`);
          cfg.content.innerHTML = `
            <span class="slot__placeholder-icon" aria-hidden="true">+</span>
            <span class="slot__placeholder-label">${cfg.label}</span>
          `;
        }
      }

      const bothFilled = Boolean(this.slots[0] && this.slots[1]);
      const anyFilled = Boolean(this.slots[0] || this.slots[1]);
      this.dom["btn-combine"].disabled = !bothFilled;
      this.dom["btn-swap"].disabled = !anyFilled;
      this.dom["btn-clear"].disabled = !anyFilled;
    }

    renderCategoryFilters() {
      const categories = ["all", ...new Set(this.elements.map((e) => e.category))];
      this.dom["filter-pills"].innerHTML = categories
        .map((cat) => {
          const meta = CATEGORY_META[cat] || { label: cat, icon: "•" };
          const active = cat === this.activeCategory ? "is-active" : "";
          return `<button type="button" class="filter-pill ${active}" data-category="${escapeHtml(cat)}" role="tab" aria-selected="${cat === this.activeCategory}">${escapeHtml(meta.label)}</button>`;
        })
        .join("");
    }

    getFilteredElements() {
      const query = this.searchQuery.trim().toLowerCase();
      let list = this.discovered.map((id) => this.elementsById.get(id)).filter(Boolean);

      if (this.activeCategory !== "all") {
        list = list.filter((el) => el.category === this.activeCategory);
      }

      if (query) {
        list = list.filter(
          (el) =>
            el.name.toLowerCase().includes(query) ||
            el.category.toLowerCase().includes(query) ||
            (el.description && el.description.toLowerCase().includes(query))
        );
      }

      if (this.sortMode === "alpha") {
        list.sort((a, b) => a.name.localeCompare(b.name));
      } else if (this.sortMode === "tier") {
        list.sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name));
      } else if (this.sortMode === "category") {
        list.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
      }

      return list;
    }

    renderInventory() {
      const list = this.getFilteredElements();
      this.dom["inventory-showing"].textContent = `${list.length} ${list.length === 1 ? "item" : "items"}`;

      if (list.length === 0) {
        this.dom["elements-grid"].innerHTML = "";
        this.dom["empty-filter"].classList.remove("hidden");
        return;
      }

      this.dom["empty-filter"].classList.add("hidden");

      const html = list
        .map((el) => {
          const inA = this.slots[0] === el.id;
          const inB = this.slots[1] === el.id;
          const selected = inA || inB;
          const badge = inA && inB ? "1 & 2" : inA ? "1" : inB ? "2" : "";
          const classes = [
            "element-card",
            selected ? "is-selected" : "",
            this.newlyUnlockedIds.has(el.id) ? "is-newly-unlocked" : "",
            this.pulsingId === el.id ? "is-pulse" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return `
            <button
              type="button"
              class="${classes}"
              draggable="true"
              data-element-id="${escapeHtml(el.id)}"
              style="--el-color: ${escapeHtml(el.color || "#d4ab63")}"
              title="${escapeHtml(el.name)} — ${escapeHtml(el.description)}"
              role="listitem"
            >
              ${this.newlyUnlockedIds.has(el.id) ? '<span class="element-card__new-dot" aria-label="New discovery"></span>' : ""}
              ${badge ? `<span class="element-card__slot-badge" aria-label="In slot ${badge}">${badge}</span>` : ""}
              <span class="element-card__orb" aria-hidden="true">${escapeHtml(el.icon)}</span>
              <span class="element-card__name">${escapeHtml(el.name)}</span>
              <span class="element-card__tier">Tier ${el.tier}</span>
            </button>
          `;
        })
        .join("");

      this.dom["elements-grid"].innerHTML = html;
    }

    renderRecentDiscoveries() {
      const nonStarters = this.discovered.filter((id) => !this.starterIds.includes(id));
      const recent = nonStarters.slice(-6).reverse();

      if (recent.length === 0) {
        this.dom["recent-list"].innerHTML = '<span class="recent-strip__empty">New discoveries will appear here.</span>';
        return;
      }

      this.dom["recent-list"].innerHTML = recent
        .map((id) => {
          const el = this.elementsById.get(id);
          if (!el) return "";
          return `
            <button type="button" class="recent-chip" data-recent-id="${escapeHtml(el.id)}" title="Place ${escapeHtml(el.name)} in the crucible">
              <span aria-hidden="true">${escapeHtml(el.icon)}</span>
              <span>${escapeHtml(el.name)}</span>
            </button>
          `;
        })
        .join("");
    }

    renderIdleResult() {
      const card = this.dom["result-card"];
      card.className = "result-card result-card--idle";
      card.innerHTML = `
        <p class="result-card__idle-text">
          Select <strong>two elements</strong> from your grimoire shelf to begin transmutation.
          <span class="result-card__tip">Try combining <kbd>Fire</kbd> + <kbd>Water</kbd>.</span>
        </p>
      `;
    }

    showResultNew(resultEl, elA, elB) {
      const card = this.dom["result-card"];
      card.className = "result-card result-card--new";
      card.style.setProperty("--result-color", resultEl.color || "#4ade80");
      card.innerHTML = `
        <div class="result-card__badge-icon" aria-hidden="true">${escapeHtml(resultEl.icon)}</div>
        <div class="result-card__body">
          <span class="result-card__eyebrow">✦ New Discovery</span>
          <h3 class="result-card__title">${escapeHtml(resultEl.name)}</h3>
          <p class="result-card__formula">${escapeHtml(elA.icon)} ${escapeHtml(elA.name)} + ${escapeHtml(elB.icon)} ${escapeHtml(elB.name)} = ${escapeHtml(resultEl.name)}</p>
          <p class="result-card__desc">${escapeHtml(resultEl.description)}</p>
        </div>
        <div class="result-card__actions">
          <button type="button" class="ghost-btn ghost-btn--accent" data-use-result="${escapeHtml(resultEl.id)}">Use it</button>
        </div>
      `;
    }

    showResultKnown(resultEl, elA, elB, isNewRecipe) {
      const card = this.dom["result-card"];
      card.className = "result-card result-card--known";
      card.style.setProperty("--result-color", resultEl.color || "#fbbf24");
      const eyebrow = isNewRecipe ? "★ New Formula · Element Already Known" : "Already Discovered";
      card.innerHTML = `
        <div class="result-card__badge-icon" aria-hidden="true">${escapeHtml(resultEl.icon)}</div>
        <div class="result-card__body">
          <span class="result-card__eyebrow">${eyebrow}</span>
          <h3 class="result-card__title">${escapeHtml(resultEl.name)}</h3>
          <p class="result-card__formula">${escapeHtml(elA.icon)} ${escapeHtml(elA.name)} + ${escapeHtml(elB.icon)} ${escapeHtml(elB.name)} = ${escapeHtml(resultEl.name)}</p>
          <p class="result-card__desc">Already in your grimoire — try combining it with something new!</p>
        </div>
        <div class="result-card__actions">
          <button type="button" class="ghost-btn" data-use-result="${escapeHtml(resultEl.id)}">Use it</button>
        </div>
      `;
    }

    showResultNone(message, elA = null, elB = null) {
      const card = this.dom["result-card"];
      card.className = "result-card result-card--none";
      card.style.setProperty("--result-color", "#f87171");
      const formula =
        elA && elB
          ? `<p class="result-card__formula">${escapeHtml(elA.icon)} ${escapeHtml(elA.name)} + ${escapeHtml(elB.icon)} ${escapeHtml(elB.name)} → ∅</p>`
          : "";
      card.innerHTML = `
        <div class="result-card__badge-icon" aria-hidden="true">💨</div>
        <div class="result-card__body">
          <span class="result-card__eyebrow">No Reaction</span>
          <h3 class="result-card__title">Nothing Formed</h3>
          ${formula}
          <p class="result-card__desc">${escapeHtml(message)}</p>
        </div>
      `;
    }

    openJournalModal() {
      this.dom["journal-modal"].classList.remove("hidden");
      this.renderJournalBody();
    }

    renderJournalBody() {
      const body = this.dom["journal-body"];
      this.dom["journal-subtitle"].textContent =
        `${this.discoveredRecipes.size} / ${this.recipes.length} formulas unveiled · ${this.discoveredSet.size} / ${this.elements.length} elements`;

      document.querySelectorAll("[data-journal-tab]").forEach((btn) => {
        const active = btn.dataset.journalTab === this.activeJournalTab;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });

      if (this.activeJournalTab === "recipes") {
        const known = Array.from(this.discoveredRecipes)
          .map((key) => this.recipeMap.get(key))
          .filter(Boolean);

        if (known.length === 0) {
          body.innerHTML = '<p class="confirm-text">No recipes discovered yet. Combine elements in the crucible to fill your journal!</p>';
          return;
        }

        body.innerHTML = `
          <div class="recipe-list">
            ${known
              .map((rec) => {
                const a = this.elementsById.get(rec.ingredients[0]);
                const b = this.elementsById.get(rec.ingredients[1]);
                const r = this.elementsById.get(rec.result);
                return `
                  <div class="recipe-row">
                    <div class="recipe-row__formula">
                      <span>${escapeHtml(a.icon)} ${escapeHtml(a.name)}</span>
                      <span class="recipe-row__op">+</span>
                      <span>${escapeHtml(b.icon)} ${escapeHtml(b.name)}</span>
                      <span class="recipe-row__op">=</span>
                      <span class="recipe-row__result">${escapeHtml(r.icon)} ${escapeHtml(r.name)}</span>
                    </div>
                    <button type="button" class="ghost-btn" data-load-pair="${escapeHtml(a.id)}|${escapeHtml(b.id)}">Load</button>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      } else if (this.activeJournalTab === "categories") {
        const cats = [...new Set(this.elements.map((e) => e.category))];
        body.innerHTML = `
          <div class="mastery-grid">
            ${cats
              .map((cat) => {
                const meta = CATEGORY_META[cat] || { label: cat, icon: "•" };
                const total = this.elements.filter((e) => e.category === cat).length;
                const found = this.elements.filter((e) => e.category === cat && this.discoveredSet.has(e.id)).length;
                const pct = total ? Math.round((found / total) * 100) : 0;
                return `
                  <div class="mastery-card">
                    <div class="mastery-card__top">
                      <span>${escapeHtml(meta.icon)} ${escapeHtml(meta.label)}</span>
                      <span class="mastery-card__count">${found} / ${total}</span>
                    </div>
                    <div class="progress-bar">
                      <div class="progress-bar__fill" style="width:${pct}%"></div>
                    </div>
                  </div>
                `;
              })
              .join("")}
          </div>
        `;
      } else {
        const hints = this.getCraftableHints().slice(0, 6);
        if (hints.length === 0) {
          body.innerHTML = '<p class="confirm-text">✨ Remarkable! No undiscovered craftable combinations remain.</p>';
          return;
        }

        body.innerHTML = hints
          .map((hint) => {
            const a = this.elementsById.get(hint.ingredients[0]);
            return `
              <div class="hint-card">
                <div>
                  <p class="hint-card__riddle">${escapeHtml(hint.hint)}</p>
                  <p class="hint-card__sub">One ingredient: <strong>${escapeHtml(a.icon)} ${escapeHtml(a.name)}</strong></p>
                </div>
                <button type="button" class="ghost-btn ghost-btn--accent" data-hint-slot="${escapeHtml(a.id)}">Place ${escapeHtml(a.name)}</button>
              </div>
            `;
          })
          .join("");
      }
    }

    openVictoryModal() {
      this.audio.playVictory();
      this.fx.burst({ color: "#fde68a", count: 65, speed: 5.5 });
      this.dom["victory-stats"].innerHTML =
        `You discovered all <strong>${this.elements.length} elements</strong> and unlocked <strong>${this.discoveredRecipes.size} formulas</strong> across <strong>${this.attempts} attempts</strong>.`;
      this.dom["victory-modal"].classList.remove("hidden");
    }

    closeModal(modalId) {
      const el = document.getElementById(modalId);
      if (el) el.classList.add("hidden");
    }

    showToast(message) {
      const el = document.createElement("div");
      el.className = "toast";
      el.textContent = message;
      this.dom["toast-region"].appendChild(el);
      setTimeout(() => el.remove(), 2600);
    }

    bindEvents() {
      // Top toolbar actions
      this.dom["btn-hint"].addEventListener("click", () => this.showNextHint());
      this.dom["btn-hint-next"].addEventListener("click", () => this.showNextHint());
      this.dom["btn-hint-close"].addEventListener("click", () => this.hideHintBanner());

      this.dom["btn-journal"].addEventListener("click", () => this.openJournalModal());

      this.dom["btn-sound"].addEventListener("click", () => {
        this.soundEnabled = !this.soundEnabled;
        this.audio.setEnabled(this.soundEnabled);
        this.dom["btn-sound"].setAttribute("aria-pressed", String(this.soundEnabled));
        this.saveProgress();
        if (this.soundEnabled) this.audio.playSelect(0);
      });

      this.dom["toggle-autobrew"].addEventListener("change", (e) => {
        this.autoBrew = e.target.checked;
        this.saveProgress();
        if (this.autoBrew && this.slots[0] && this.slots[1]) {
          this.combineSelected();
        }
      });

      this.dom["btn-reset"].addEventListener("click", () => {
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

      // Crucible controls
      this.dom["slot-a"].addEventListener("click", () => this.clearSlot(0));
      this.dom["slot-b"].addEventListener("click", () => this.clearSlot(1));
      this.dom["btn-combine"].addEventListener("click", () => this.combineSelected());
      this.dom["btn-swap"].addEventListener("click", () => this.swapSlots());
      this.dom["btn-clear"].addEventListener("click", () => this.clearSlots());

      // Drag-and-drop on slots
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
          const elementId = e.dataTransfer.getData("text/plain");
          if (elementId) this.selectElement(elementId, idx);
        });
      });

      // Also allow dropping anywhere on the altar to auto-fill the next available slot
      this.dom["altar"].addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      });
      this.dom["altar"].addEventListener("drop", (e) => {
        if (e.target.closest(".slot")) return;
        e.preventDefault();
        const elementId = e.dataTransfer.getData("text/plain");
        if (elementId) this.selectElement(elementId);
      });

      // Delegated drag & click on element inventory grid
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

      // Result "Use it" button
      this.dom["result-card"].addEventListener("click", (e) => {
        const btn = e.target.closest("[data-use-result]");
        if (!btn) return;
        this.clearSlots(false);
        this.selectElement(btn.dataset.useResult, 0);
      });

      // Recent discoveries quick chip
      this.dom["recent-list"].addEventListener("click", (e) => {
        const chip = e.target.closest("[data-recent-id]");
        if (!chip) return;
        this.selectElement(chip.dataset.recentId);
      });

      // Search, sort, and category filter
      this.dom["search-input"].addEventListener("input", (e) => {
        this.searchQuery = e.target.value;
        this.renderInventory();
      });

      this.dom["sort-select"].addEventListener("change", (e) => {
        this.sortMode = e.target.value;
        this.renderInventory();
      });

      this.dom["filter-pills"].addEventListener("click", (e) => {
        const pill = e.target.closest("[data-category]");
        if (!pill) return;
        this.activeCategory = pill.dataset.category;
        this.renderCategoryFilters();
        this.renderInventory();
      });

      this.dom["btn-clear-filter"].addEventListener("click", () => {
        this.activeCategory = "all";
        this.searchQuery = "";
        this.dom["search-input"].value = "";
        this.renderCategoryFilters();
        this.renderInventory();
      });

      // Journal tabs & interactive rows
      document.querySelectorAll("[data-journal-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.activeJournalTab = btn.dataset.journalTab;
          this.renderJournalBody();
        });
      });

      this.dom["journal-body"].addEventListener("click", (e) => {
        const loadBtn = e.target.closest("[data-load-pair]");
        if (loadBtn) {
          const [a, b] = loadBtn.dataset.loadPair.split("|");
          this.loadPairIntoCrucible(a, b, true);
          return;
        }
        const hintBtn = e.target.closest("[data-hint-slot]");
        if (hintBtn) {
          this.clearSlots(false);
          this.selectElement(hintBtn.dataset.hintSlot, 0);
          this.closeModal("journal-modal");
        }
      });

      // Modal close buttons & backdrop clicks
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
          if (openModal) {
            openModal.classList.add("hidden");
          } else {
            this.clearSlots();
          }
          return;
        }

        const openModal = document.querySelector(".modal-backdrop:not(.hidden)");
        if (inInput || openModal) return;

        if ((e.key === "Enter" || e.key === " ") && this.slots[0] && this.slots[1]) {
          // Only trigger if focus isn't already activating a different button
          if (document.activeElement === document.body || document.activeElement === this.dom["btn-combine"]) {
            e.preventDefault();
            this.combineSelected();
          }
        } else if (e.key.toLowerCase() === "h") {
          this.showNextHint();
        } else if (e.key.toLowerCase() === "j") {
          this.openJournalModal();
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
