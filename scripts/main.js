import { JKActor } from "./documents/actor.js";
import { JKCharacterSheet } from "./sheets/character-sheet.js";
import { JKNpcSheet } from "./sheets/npc-sheet.js";
import { JKInvocacaoSheet } from "./sheets/invocacao-sheet.js";
import { JKItemSheet } from "./sheets/item-sheet.js";
import { registerDamageApplicationHooks } from "./rolls/damage-application.js";

Hooks.once("init", async function () {
  game.jiujitsuKaisen = game.jiujitsuKaisen ?? {};

  game.settings.register("jiujitsu-kaisen", "usarRegraDeCarga", {
    name: "Usar regra de carga",
    hint: "Aplica as penalidades de sobrecarga à Defesa e ao Deslocamento. O inventário continua registrando os espaços ocupados.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    requiresReload: true
  });

  CONFIG.Actor.documentClass = JKActor;

  Handlebars.registerHelper("jkGte", function (a, b) {
    return Number(a) >= Number(b);
  });

  Handlebars.registerHelper("jkEq", function (a, b) {
    return a === b;
  });

  const { DocumentSheetConfig } = foundry.applications.apps;
  const { Actor, Item } = foundry.documents;
  const { ActorSheet, ItemSheet } = foundry.appv1.sheets;

  DocumentSheetConfig.unregisterSheet(Actor, "core", ActorSheet);

  DocumentSheetConfig.registerSheet(Actor, "jiujitsu-kaisen", JKCharacterSheet, {
    types: ["character"],
    makeDefault: true
  });

  DocumentSheetConfig.registerSheet(Actor, "jiujitsu-kaisen", JKNpcSheet, {
    types: ["character"],
    label: "Jiujitsu Kaisen · NPC",
    makeDefault: false
  });
  DocumentSheetConfig.registerSheet(Actor, "jiujitsu-kaisen", JKInvocacaoSheet, {
    types: ["invocacao"],
    makeDefault: true
  });

  DocumentSheetConfig.unregisterSheet(Item, "core", ItemSheet);

  DocumentSheetConfig.registerSheet(Item, "jiujitsu-kaisen", JKItemSheet, {
    types: ["item", "arma", "consumivel", "equipamento", "tesouro", "habilidade", "feitico", "acao"],
    makeDefault: true
  });

  registerDamageApplicationHooks();

  try {
    await foundry.applications.handlebars.loadTemplates([
      "systems/jiujitsu-kaisen/templates/partials/header.hbs",
      "systems/jiujitsu-kaisen/templates/partials/principal.hbs",
      "systems/jiujitsu-kaisen/templates/partials/recursos-combate.hbs",
      "systems/jiujitsu-kaisen/templates/partials/tecnicas.hbs",
      "systems/jiujitsu-kaisen/templates/partials/combate.hbs",
      "systems/jiujitsu-kaisen/templates/partials/inventario.hbs",
      "systems/jiujitsu-kaisen/templates/partials/treinamentos.hbs",
      "systems/jiujitsu-kaisen/templates/partials/votos.hbs",
      "systems/jiujitsu-kaisen/templates/partials/notas.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/description.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/inventory-stats.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/weapon-details.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/weapon-enchantments.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/consumable-details.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/equipment-details.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/equipment-enchantments.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/ability-details.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/spell-details.hbs",
      "systems/jiujitsu-kaisen/templates/items/partials/action-details.hbs"
    ]);
  } catch (error) {
    console.error("Jiujitsu Kaisen | Falha ao carregar os templates.", error);
    ui.notifications?.error("O Jiujitsu Kaisen não conseguiu carregar os templates da ficha.");
  }
});

const redesenhosPendentes = new WeakSet();

Hooks.on("updateItem", (item, _changes, options) => {
  if (!options?.jiujitsuKaisenAtualizarAtor) return;
  const actor = item.actor;
  if (!actor || redesenhosPendentes.has(actor)) return;

  redesenhosPendentes.add(actor);
  requestAnimationFrame(() => {
    redesenhosPendentes.delete(actor);
    for (const app of Object.values(actor.apps ?? {})) {
      if (app?.rendered && (app instanceof JKCharacterSheet || app instanceof JKInvocacaoSheet)) {
        app.render(false, { renderContext: "updateItem" });
      }
    }
  });
});
