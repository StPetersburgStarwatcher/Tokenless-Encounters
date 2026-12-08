// Tokenless Encounters: theater-of-mind combat for any game system.
//  - "Add Characters" in the Combat Tracker builds an encounter from the Actors
//    directory, no scene or tokens needed.
//  - A count above 1 makes numbered copies ("Thug 2", "Thug 3"...) in an
//    "Encounter Extras" folder so each extra tracks its own health; they are
//    offered for deletion when the encounter ends.
//  - Each combatant's owner can pick a target among the other combatants, right
//    in the tracker. Systems and macros read it through the module API.

const ID = 'tokenless-encounters';
const { DialogV2 } = foundry.applications.api;
const t = (key, data) => data ? game.i18n.format(`TLE.${key}`, data) : game.i18n.localize(`TLE.${key}`);
const esc = s => foundry.utils.escapeHTML ? foundry.utils.escapeHTML(String(s ?? '')) : String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

Hooks.once('init', () => {
  game.settings.register(ID, 'extrasFolder', {
    name: 'TLE.Settings.ExtrasFolder', hint: 'TLE.Settings.ExtrasFolderHint',
    scope: 'world', config: true, type: String, default: 'Encounter Extras',
  });
  game.settings.register(ID, 'cleanup', {
    name: 'TLE.Settings.Cleanup', hint: 'TLE.Settings.CleanupHint',
    scope: 'world', config: true, type: String, default: 'ask',
    choices: { ask: 'TLE.Settings.CleanupAsk', always: 'TLE.Settings.CleanupAlways', never: 'TLE.Settings.CleanupNever' },
  });
  game.settings.register(ID, 'showTargets', {
    name: 'TLE.Settings.ShowTargets', hint: 'TLE.Settings.ShowTargetsHint',
    scope: 'world', config: true, type: Boolean, default: true,
    onChange: () => ui.combat?.render(),
  });
});

Hooks.once('ready', () => {
  const api = { openSetup, getTarget, setTarget, targetsFor, isExtra };
  game.modules.get(ID).api = api;
  Hooks.callAll('tokenlessEncountersReady', api);
});

// ---------------------------------------------------------------------------
// Targets

function combatantFor(actor, combat = game.combat) {
  if (!actor || !combat) return null;
  return combat.combatants.find(c => c.actor?.uuid === actor.uuid || c.actorId === actor.id) ?? null;
}

/** The Actor this actor's combatant has picked as its target in the current encounter, or null. */
function getTarget(actorOrCombatant, combat = game.combat) {
  const c = actorOrCombatant instanceof Combatant ? actorOrCombatant : combatantFor(actorOrCombatant, combat);
  const id = c?.getFlag(ID, 'target');
  return id ? c.combat?.combatants.get(id)?.actor ?? null : null;
}

/** Pick (or clear, with null) the target for an actor's combatant. */
async function setTarget(actorOrCombatant, target, combat = game.combat) {
  const c = actorOrCombatant instanceof Combatant ? actorOrCombatant : combatantFor(actorOrCombatant, combat);
  if (!c) return;
  const tc = !target ? null : target instanceof Combatant ? target : combatantFor(target, c.combat);
  if (tc) await c.setFlag(ID, 'target', tc.id);
  else await c.unsetFlag(ID, 'target');
  Hooks.callAll('tokenlessEncountersTarget', c, tc?.actor ?? null);
}

/** Targets for an attack by this actor: the user's targeted tokens if any, else the picked target. */
function targetsFor(actor) {
  const tokens = [...(game.user.targets ?? [])].map(tok => tok.actor).filter(Boolean);
  if (tokens.length) return tokens;
  const picked = getTarget(actor);
  return picked ? [picked] : [];
}

function isExtra(actor) {
  return !!actor?.getFlag(ID, 'extra');
}

async function pickTargetDialog(combatant) {
  const others = combatant.combat.combatants.filter(c => c.id !== combatant.id && c.actor && c.visible);
  if (!others.length) return ui.notifications.info(t('NoOneElse'));
  const current = combatant.getFlag(ID, 'target') ?? '';
  const options = others.map(c => `<option value="${c.id}" ${c.id === current ? 'selected' : ''}>${esc(c.name)}${c.isDefeated ? ` (${t('Down')})` : ''}</option>`).join('');
  const choice = await DialogV2.wait({
    window: { title: t('PickTargetFor', { name: combatant.name }), icon: 'fa-solid fa-crosshairs' },
    classes: [ID],
    position: { width: 340 },
    content: `<div class="tle-form"><select name="target"><option value="">${t('NoTarget')}</option>${options}</select></div>`,
    buttons: [{ action: 'ok', label: t('SetTarget'), icon: 'fa-solid fa-crosshairs', default: true,
      callback: (ev, b) => b.form.elements.target.value }],
    rejectClose: false,
  });
  if (choice == null || choice === 'ok') return;
  await setTarget(combatant, choice ? combatant.combat.combatants.get(choice) : null);
}

// ---------------------------------------------------------------------------
// Combat Tracker

// Registered at setup so a system's own tracker hooks (added during init) run first
Hooks.once('setup', () => Hooks.on('renderCombatTracker', renderTracker));

function renderTracker(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root) return;

  // Add Characters button (GM). Skip if the system already ships its own.
  if (game.user.isGM && !root.querySelector('.tle-bar, .mage-encounter-bar')) {
    const bar = document.createElement('div');
    bar.className = 'tle-bar';
    bar.innerHTML = `<button type="button" data-tooltip="${esc(t('AddHint'))}"><i class="fa-solid fa-users"></i> ${esc(t('AddCharacters'))}</button>`;
    bar.querySelector('button').addEventListener('click', ev => { ev.preventDefault(); openSetup(); });
    const anchor = root.querySelector('.combat-tracker-header, header');
    if (anchor) anchor.after(bar); else root.prepend(bar);
  }

  const combat = app.viewed ?? game.combat;
  if (!combat || !game.settings.get(ID, 'showTargets')) return;
  for (const li of root.querySelectorAll('li.combatant[data-combatant-id]')) {
    const c = combat.combatants.get(li.dataset.combatantId);
    if (!c?.actor) continue;
    const target = getTarget(c, combat);
    const showTarget = target && (c.isOwner || game.user.isGM || !c.hidden);
    if (showTarget && !li.querySelector('.tle-target')) {
      const tag = document.createElement('div');
      tag.className = 'tle-target';
      tag.innerHTML = `<i class="fa-solid fa-crosshairs"></i> ${esc(target.name)}`;
      li.querySelector('.token-name .name')?.after(tag);
    }
    if (!c.isOwner) continue;
    const controls = li.querySelector('.combatant-controls');
    if (!controls || controls.querySelector('.tle-pick')) continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `inline-control combatant-control icon fa-solid fa-crosshairs tle-pick ${target ? 'active' : ''}`;
    btn.dataset.tooltip = t('PickTarget');
    btn.setAttribute('aria-label', t('PickTarget'));
    btn.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); pickTargetDialog(c); });
    const effects = controls.querySelector('.token-effects');
    if (effects) effects.before(btn); else controls.append(btn);
  }
}

// Forget targets that pointed at a removed combatant
Hooks.on('deleteCombatant', async combatant => {
  if (game.users.activeGM?.id !== game.user.id) return;
  const stale = combatant.combat?.combatants.filter(c => c.getFlag(ID, 'target') === combatant.id) ?? [];
  for (const c of stale) await c.unsetFlag(ID, 'target');
});

// When the fight ends, offer to remove the extras made for it
Hooks.on('deleteCombat', async combat => {
  if (game.users.activeGM?.id !== game.user.id) return;
  const mode = game.settings.get(ID, 'cleanup');
  if (mode === 'never') return;
  // Extras still in the fight, plus ones made for it and removed from the tracker since
  const madeHere = game.actors.filter(a => a.getFlag(ID, 'combat') === combat.id);
  const extras = [...combat.combatants.map(c => c.actor), ...madeHere].filter(a => isExtra(a) && a.id
    && !game.combats.some(other => other.id !== combat.id && other.combatants.some(c => c.actorId === a.id)));
  const unique = [...new Map(extras.map(a => [a.id, a])).values()];
  if (!unique.length) return;
  const ok = mode === 'always' || await DialogV2.confirm({
    window: { title: t('EncounterOver') },
    classes: [ID],
    content: `<p>${esc(t('DeleteExtras', { count: unique.length }))}</p><p class="tle-note">${unique.map(a => esc(a.name)).join(', ')}</p>`,
  });
  if (ok) await Actor.deleteDocuments(unique.map(a => a.id));
});

// ---------------------------------------------------------------------------
// Encounter setup

async function openSetup() {
  if (!game.user.isGM) return ui.notifications.warn(t('GMOnly'));
  // Add to the encounter the tracker is showing; game.combat can be another active one
  const existing = ui.combat?.viewed ?? game.combat ?? null;
  const inCombat = new Set(existing?.combatants.map(c => c.actorId) ?? []);
  const extrasFolder = game.settings.get(ID, 'extrasFolder') || 'Encounter Extras';
  const actors = game.actors.filter(a => !isExtra(a) && a.visible && a.folder?.name !== extrasFolder).sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  const pcs = actors.filter(a => a.hasPlayerOwner);
  const groups = new Map();
  for (const a of actors) {
    if (a.hasPlayerOwner) continue;
    const key = a.folder?.name ?? t('NoFolder');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }
  const row = (a, withCount) => `
    <label class="tle-row ${inCombat.has(a.id) ? 'in' : ''}" data-name="${esc(a.name.toLowerCase())}">
      <input type="checkbox" name="pick.${a.id}" ${a.hasPlayerOwner && !inCombat.has(a.id) ? 'checked' : ''}>
      <img src="${esc(a.img)}" alt="">
      <span class="tle-name">${esc(a.name)}${inCombat.has(a.id) ? ` <small>(${esc(t('AlreadyIn'))})</small>` : ''}</span>
      ${withCount ? `<span class="tle-count" data-tooltip="${esc(t('HowMany'))}"><i class="fa-solid fa-xmark"></i><input type="number" name="count.${a.id}" value="1" min="1" max="30"></span>` : ''}
    </label>`;
  const section = (title, list, withCount) => `<details class="tle-group" ${withCount ? '' : 'open'}>
      <summary>${esc(title)} <small>(${list.length})</small></summary>${list.map(a => row(a, withCount)).join('')}</details>`;
  const content = `<div class="tle-form tle-setup">
    <p class="tle-note">${esc(t('SetupNote'))}</p>
    <input type="search" class="tle-search" placeholder="${esc(t('Search'))}">
    <div class="tle-list">
      ${pcs.length ? section(t('PlayerCharacters'), pcs, false) : ''}
      ${[...groups.entries()].sort(([a], [b]) => a.localeCompare(b, game.i18n.lang)).map(([name, list]) => section(name, list, true)).join('')}
    </div>
    <label class="tle-opt"><input type="checkbox" name="rollNpc" checked> ${esc(t('RollNPC'))}</label>
  </div>`;

  const picked = await DialogV2.wait({
    window: { title: t('SetupTitle'), icon: 'fa-solid fa-users' },
    classes: [ID],
    position: { width: 460 },
    content,
    render: (ev, dialog) => {
      const el = dialog.element ?? dialog;
      const search = el.querySelector('.tle-search');
      search?.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        for (const r of el.querySelectorAll('.tle-row')) r.hidden = !!q && !r.dataset.name.includes(q);
        for (const g of el.querySelectorAll('.tle-group')) {
          const any = [...g.querySelectorAll('.tle-row')].some(r => !r.hidden);
          g.hidden = !any;
          if (q && any) g.open = true;
        }
      });
      // Typing a count ticks the box
      for (const n of el.querySelectorAll('.tle-count input')) n.addEventListener('input', () => {
        const box = n.closest('.tle-row').querySelector('input[type=checkbox]');
        if (Number(n.value) > 0) box.checked = true;
      });
    },
    buttons: [{
      action: 'ok', label: t('AddToEncounter'), icon: 'fa-solid fa-swords', default: true,
      callback: (ev, b) => new foundry.applications.ux.FormDataExtended(b.form).object,
    }],
    rejectClose: false,
  });
  if (!picked || typeof picked !== 'object') return;
  const chosen = actors.filter(a => picked[`pick.${a.id}`]);
  if (!chosen.length) return;

  let combat = existing?.id && game.combats.has(existing.id) ? existing : null;
  if (!combat) {
    combat = await getDocumentClass('Combat').create({ scene: null, active: true });
    await combat.activate?.();
  }

  const folderName = extrasFolder;
  const combatantData = [];
  let folder = null;
  for (const actor of chosen) {
    const count = Math.max(Number(picked[`count.${actor.id}`]) || 1, 1);
    if (!inCombat.has(actor.id)) combatantData.push({ actorId: actor.id, name: actor.name, img: actor.img, hidden: false });
    if (count < 2) continue;
    folder ??= game.folders.find(f => f.type === 'Actor' && f.name === folderName)
      ?? await Folder.create({ name: folderName, type: 'Actor' });
    // Number on from any copies already made: Thug 2, Thug 3...
    const taken = new Set(game.actors.filter(a => isExtra(a)).map(a => a.name));
    const names = [];
    for (let n = 2; names.length < count - 1; n++) if (!taken.has(`${actor.name} ${n}`)) names.push(`${actor.name} ${n}`);
    const base = actor.toObject();
    delete base._id;
    delete base.sort;
    const copies = names.map(name => foundry.utils.mergeObject(foundry.utils.deepClone(base), {
      name, folder: folder.id, [`flags.${ID}.extra`]: true, [`flags.${ID}.source`]: actor.uuid, [`flags.${ID}.combat`]: combat.id,
      'prototypeToken.name': name,
    }));
    const made = await Actor.createDocuments(copies);
    for (const c of made) combatantData.push({ actorId: c.id, name: c.name, img: c.img, hidden: false });
  }
  if (combatantData.length) await combat.createEmbeddedDocuments('Combatant', combatantData);
  if (picked.rollNpc) await combat.rollNPC();
  ui.combat?.render(true);
  ui.notifications.info(t('Added', { count: combatantData.length }));
}
