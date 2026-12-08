import { obterAjustesCadastro } from "../items/normalizar-item.js";
import { renderRollSection } from "./roll-service.js";
import { aguardarEdicoesDeAtributo } from "../listeners/attribute-listener.js";
import { obterModificadorAtributo } from "../helpers/atributos.js";
import { obterBonusTreino, obterNivel } from "../helpers/proficiencia.js";
import { formatBonus, getNaturalD20Result, getNumericBonus } from "./roll-utils.js";

const ROLL_MODE_OPTIONS = {
  publicroll: "Public Roll",
  gmroll: "Private GM Roll",
  blindroll: "Blind GM Roll",
  selfroll: "Self Roll"
};

export async function rollWeaponAttack(actor, itemId, options = {}) {
  const item = actor?.items?.get(itemId);
  const itemType = ["arma", "equipamento", "consumivel", "tesouro"].includes(item?.type) ? item.type : item?.system?.categoria;

  if (!item || itemType !== "arma") {
    ui.notifications?.warn("Item de arma não encontrado na ficha.");
    return;
  }

  const incluiProgressao = options.includeProgression !== false;
  const config = await promptWeaponAttackConfig(incluiProgressao);
  if (!config || await aguardarEdicoesDeAtributo(actor) === false) return;

  const alvos = Array.from(game.user?.targets ?? []);
  if (alvos.length > 1) {
    ui.notifications?.warn("Marque um único alvo para rolar este ataque.");
    return;
  }

  const alvo = alvos[0];
  const rollMode = config.rollMode || game.settings.get("core", "rollMode");
  const weaponName = item.name ?? "Ataque";
  const attackFormula = buildAttackFormula(actor, item, config, options);

  const attackRoll = await evaluateFormula(attackFormula, actor);
  const naturalD20 = getNaturalD20Result(attackRoll);
  const { margin, multiplier } = getCriticalConfig(item);
  // A fórmula exibida depende apenas do d20, sem revelar a Defesa do alvo.
  const criticoPotencial = naturalD20 === 20
    || (naturalD20 !== null && naturalD20 > 1 && naturalD20 >= margin);
  const damageFormula = buildDamageFormula(actor, item, config, {
    critical: criticoPotencial,
    multiplier
  });
  const damageRoll = damageFormula ? await evaluateFormula(damageFormula, actor) : null;
  const token = actor.token;
  const hasConsumable = Boolean(item.system?.arma?.consumivel);
  const speaker = ChatMessage.getSpeaker({ actor, token });

  const mensagem = {
    speaker,
    flags: {
      "jiujitsu-kaisen": {
        cartaoAtaque: true,
        ...(hasConsumable ? { origemMunicao: token?.uuid ?? actor.uuid } : {})
      }
    },
    content: await buildAttackContent({ item, weaponName, attackRoll, naturalD20, criticoPotencial, damageRoll, hasConsumable }),
    rolls: damageRoll ? [attackRoll, damageRoll] : [attackRoll]
  };
  const ataque = await ChatMessage.create(ChatMessage.applyRollMode(mensagem, rollMode));

  if (alvo && ataque?.id && rollMode !== "selfroll") {
    await publicarComparacaoDoAtaque({
      weaponName, speaker, alvo, attackRoll, damageRoll, naturalD20, criticoPotencial, ataqueId: ataque.id
    });
  }
}

async function publicarComparacaoDoAtaque({
  weaponName, speaker, alvo, attackRoll, damageRoll, naturalD20, criticoPotencial, ataqueId
}) {
  const whisper = ChatMessage.getWhisperRecipients("GM").map(user => user.id);
  if (!whisper.length) return;

  const defesa = obterDefesaDoAlvo(alvo.actor);
  const resultado = resolverAtaque(attackRoll.total, naturalD20, defesa, criticoPotencial);
  const estado = resultado.acertou === true ? "hit" : resultado.acertou === false ? "miss" : "unknown";
  const rotulo = resultado.desastre ? "Desastre · 1 natural"
    : resultado.critico ? "Acerto crítico"
    : estado === "hit" ? "Acertou"
    : estado === "miss" ? "Errou"
    : "Defesa indisponível";
  const destaque = resultado.desastre ? " is-fumble" : resultado.critico ? " is-critical" : "";
  const nomeAlvo = escapeHtml(alvo.name ?? alvo.actor?.name ?? "Token");
  const nomeArma = escapeHtml(weaponName);

  await ChatMessage.create({
    speaker,
    whisper,
    blind: true,
    flags: {
      "jiujitsu-kaisen": {
        ataqueComparado: ataqueId,
        alvoDaComparacao: alvo.document?.uuid
      }
    },
    content: `
      <div class="jk-attack-chat-card">
        <div class="jk-chat-roll-label">${nomeArma}</div>
        <div class="jk-attack-private-details">
          <div class="jk-attack-comparison is-${estado}${destaque}">
            <div class="jk-attack-comparison-heading">
              <strong>${rotulo}</strong>
              <span>Somente Mestre</span>
            </div>
            <div class="jk-attack-comparison-target">${nomeAlvo}</div>
            <div class="jk-attack-comparison-values">
              Ataque <strong>${attackRoll.total}</strong> × Defesa <strong>${defesa ?? "—"}</strong>
            </div>
          </div>
          ${resultado.acertou && damageRoll ? buildDamageActions(damageRoll.total) : ""}
        </div>
      </div>
    `,
    // O resultado usa a visibilidade de uma rolagem cega, inclusive nos erros.
    rolls: [attackRoll]
  });
}

async function promptWeaponAttackConfig(incluiProgressao) {
  const currentRollMode = game.settings.get("core", "rollMode") || "publicroll";

  const content = `
    <form class="jk-weapon-attack-dialog">
      ${incluiProgressao ? `
        <div class="form-group">
          <label>
            <input type="checkbox" name="trainedWithWeapon" />
            Treinado com esta arma
          </label>
        </div>
      ` : ""}
      <div class="form-group">
        <label>Bônus no Teste:</label>
        <input type="text" name="attackBonus" placeholder="ex. +1d4 ou -3" />
      </div>

      <div class="form-group">
        <label>Dano Bônus:</label>
        <input type="text" name="damageBonus" placeholder="ex. +1d4 ou -4" />
      </div>
      <div class="form-group">
        <label>
          <input type="checkbox" name="damageBonusAfterAttack" />
          Dano bônus após o ataque
        </label>
      </div>

      <div class="form-group">
        <label>Melhor/Pior de 2d20</label>
        <select name="d20Mode">
          <option value="normal">Normal</option>
          <option value="best">Melhor de 2d20</option>
          <option value="worst">Pior de 2d20</option>
        </select>
      </div>

      <div class="form-group">
        <label>Roll Mode</label>
        <select name="rollMode">
          ${Object.entries(ROLL_MODE_OPTIONS)
            .map(([value, label]) => `
              <option value="${value}" ${value === currentRollMode ? "selected" : ""}>
                ${label}
              </option>
            `)
            .join("")}
        </select>
      </div>
    </form>
  `;

  return foundry.appv1.api.Dialog.prompt({
    title: "Configuração de ataque",
    content,
    label: "Rolar Ataque",
    callback: html => {
      const form = html[0]?.querySelector("form");
      if (!form) return null;

      return {
        trainedWithWeapon: form.elements.trainedWithWeapon?.checked ?? false,
        attackBonus: form.attackBonus?.value?.trim() ?? "",
        damageBonus: form.damageBonus?.value?.trim() ?? "",
        damageBonusAfterAttack: form.elements.damageBonusAfterAttack?.checked ?? false,
        d20Mode: form.d20Mode?.value ?? "normal",
        rollMode: form.rollMode?.value ?? currentRollMode
      };
    },
    rejectClose: false
  });
}

async function evaluateFormula(formula, actor) {
  const rollData = typeof actor?.getRollData === "function"
    ? actor.getRollData()
    : actor?.system ?? {};

  return new Roll(formula, rollData).evaluate();
}

function buildAttackFormula(actor, item, config, options = {}) {
  const dice = getD20Formula(config.d20Mode);
  const attack = item.system?.arma?.ataque ?? {};
  const includeProgression = options.includeProgression !== false;
  const useDefaultAttribute = options.useDefaultAttribute !== false;
  const selectedAttribute = normalizeAttribute(attack.atributo);
  const attackAttribute = selectedAttribute || (useDefaultAttribute ? getDefaultAttackAttribute(item) : "");
  const attributeBonus = obterModificadorParaArma(actor, attackAttribute);
  const halfLevel = includeProgression ? Math.floor(obterNivel(actor.system) / 2) : 0;
  const trainingBonus = includeProgression && config.trainedWithWeapon ? obterBonusTreino(actor.system) : 0;
  const itemBonus = getNumericBonus(attack.bonus);
  const situationalBonus = normalizeFormulaBonus(config.attackBonus);

  const terms = [dice];

  for (const value of [attributeBonus, halfLevel, trainingBonus, itemBonus]) {
    if (value !== 0) terms.push(formatBonus(value));
  }

  if (situationalBonus) terms.push(situationalBonus);

  return terms.join(" ");
}

function buildDamageFormula(actor, item, config, { critical = false, multiplier = 2 } = {}) {
  const damages = getWeaponDamages(item);
  const damageExpressions = [];

  for (const damage of damages) {
    const baseDamage = String(damage.formula ?? "").trim();
    if (!baseDamage || /^[-–—]$/.test(baseDamage)) continue;

    const effectiveBaseDamage = critical
      ? multiplyDiceFormula(baseDamage, multiplier)
      : baseDamage;

    const damageAttribute = normalizeAttribute(damage.atributo);
    const attributeBonus = obterModificadorParaArma(actor, damageAttribute);

    const expressionParts = [effectiveBaseDamage];
    if (attributeBonus !== 0) expressionParts.push(formatBonus(attributeBonus));
    damageExpressions.push(normalizeFormulaStart(expressionParts.join(" ")));
  }

  let formula = damageExpressions.join(" + ");
  let damageBonus = normalizeFormulaBonus(config.damageBonus);
  if (critical && !config.damageBonusAfterAttack) {
    damageBonus = multiplyDiceFormula(damageBonus, multiplier);
  }
  if (damageBonus) formula = `${formula}${formula ? " " : ""}${damageBonus}`;

  return normalizeFormulaStart(formula);
}

async function buildAttackContent({ item, weaponName, attackRoll, naturalD20, criticoPotencial, damageRoll, hasConsumable }) {
  const consumeButton = hasConsumable
    ? `<button type="button" class="jk-spend-ammo-chat" data-item-id="${escapeHtml(item.id)}">Gastar munição</button>`
    : "";
  const attackRollHtml = await renderRollSection(attackRoll, {
    label: "Ataque",
    naturalD20,
    criticalThreat: criticoPotencial
  });
  const damageRollHtml = damageRoll ? await renderRollSection(damageRoll, { label: "Dano", damage: true }) : "";
  return `
    <div class="jk-attack-chat-card">
      <div class="jk-attack-chat-header">
        <img src="${escapeHtml(item.img ?? "icons/svg/sword.svg")}" alt="" />
        <strong>${escapeHtml(weaponName)}</strong>
      </div>
      ${attackRollHtml}
      ${damageRollHtml}
      ${damageRoll ? buildDamageActions(damageRoll.total, { publico: true }) : ""}
      ${consumeButton}
    </div>
  `;
}

function buildDamageActions(total, { publico = false } = {}) {
  const dano = Number(total);
  if (!Number.isFinite(dano) || dano <= 0) return "";
  const metade = Math.floor(dano / 2);
  return `
    <div class="jk-damage-actions jk-attack-damage-actions"${publico ? " data-jk-public-damage" : ""} role="group" aria-label="Aplicar dano ou cura">
      <button type="button" class="jk-apply-damage" data-damage="${dano}" title="Aplicar dano" aria-label="Aplicar dano"><i class="fas fa-user-minus" aria-hidden="true"></i></button>
      <button type="button" class="jk-apply-damage" data-damage="${dano * 2}" title="Aplicar dano dobrado" aria-label="Aplicar dano dobrado">2×</button>
      <button type="button" class="jk-apply-damage" data-damage="${metade}" title="Aplicar metade do dano" aria-label="Aplicar metade do dano"${metade <= 0 ? " disabled" : ""}>½</button>
      <button type="button" class="jk-apply-healing" data-healing="${dano}" title="Restaurar PV" aria-label="Restaurar PV"><i class="fas fa-user-plus" aria-hidden="true"></i></button>
    </div>
  `;
}

function getWeaponDamages(item) {
  const damages = item.system?.arma?.danos;
  if (damages && typeof damages === "object" && !Array.isArray(damages)) {
    return Object.values(damages).filter(Boolean);
  }

  const legacyDamage = item.system?.arma?.dano;
  return legacyDamage ? [legacyDamage] : [];
}

function getCriticalConfig(item) {
  const critical = item.system?.arma?.critico ?? {};
  const margin = clampInteger(critical.margem, 20, 1, 20);
  const multiplier = Math.max(1, clampInteger(critical.multiplicador, 2, 1, 10));

  return { margin, multiplier };
}

function resolverAtaque(total, naturalD20, defesa, criticoPotencial) {
  if (naturalD20 === 1) return { acertou: false, critico: false, desastre: true };
  if (naturalD20 === 20) return { acertou: true, critico: true, desastre: false };

  const acertou = defesa === null ? null : total >= defesa;
  return {
    acertou,
    critico: acertou === true && criticoPotencial,
    desastre: false
  };
}

function obterDefesaDoAlvo(actor) {
  const system = actor?.system;
  const valor = actor?.type === "invocacao" ? system?.defesa : system?.combate?.defesa?.total;
  if (valor == null || valor === "") return null;
  const defesa = Number(valor);
  return Number.isFinite(defesa) ? defesa : null;
}

function multiplyDiceFormula(formula, multiplier) {
  const safeMultiplier = Math.max(1, Number(multiplier) || 1);

  if (safeMultiplier === 1) return formula;

  return String(formula ?? "").replace(/(^|[^\w])(?:(\d+))?d(\d+)/gi, (match, prefix, count, faces) => {
    const diceCount = Number(count || 1) * safeMultiplier;
    return `${prefix}${diceCount}d${faces}`;
  });
}

function obterModificadorParaArma(actor, atributo) {
  if (!atributo) return 0;
  const preparado = actor.system.atributos?.[atributo]?.mod;
  if (actor.type === "character" && Number.isFinite(preparado)) return preparado;
  return obterModificadorAtributo(actor.system, atributo);
}

function getDefaultAttackAttribute(item) {
  const purpose = obterAjustesCadastro(item)["system.arma.proposito"] ?? item.system?.arma?.proposito;
  if (purpose === "distancia") return "destreza";
  return "forca";
}

function getD20Formula(d20Mode) {
  if (d20Mode === "best") return "2d20kh";
  if (d20Mode === "worst") return "2d20kl";
  return "1d20";
}

function normalizeFormulaStart(formula) {
  return String(formula ?? "")
    .trim()
    .replace(/^\+\s*/, "");
}

function normalizeFormulaBonus(value) {
  const bonus = String(value ?? "").trim();
  if (!bonus) return "";

  if (/^[+-]/.test(bonus)) return bonus;
  return `+ ${bonus}`;
}

function normalizeAttribute(attribute) {
  const valid = ["forca", "destreza", "constituicao", "inteligencia", "sabedoria", "presenca"];
  return valid.includes(attribute) ? attribute : "";
}

function clampInteger(value, fallback, min, max) {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;

  return Math.min(Math.max(Math.floor(number), min), max);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}



