import { podeEditarFicha, registrarEdicao } from "../helpers/permissoes.js";
import { normalizarTipoEquipamento } from "../items/normalizar-item.js";
import { formatarDescricaoDeItemChat } from "../helpers/formatters.js";
import { rollWeaponAttack } from "../rolls/attack-rolls.js";


const NOMES_ITEM_PADRAO = {
  acao: "Nova Ação",
  arma: "Novo Ataque",
  equipamento: "Novo Equipamento",
  consumivel: "Novo Consumível",
  tesouro: "Novo Tesouro"
};

function extrairPrefixo(key) {
  return key.replace(/\d+$/, "");
}

function gerarProximaChave(colecao, prefixo) {
  const indices = Object.keys(colecao ?? {})
    .map(k => parseInt(String(k).replace(prefixo, ""), 10))
    .filter(n => Number.isFinite(n) && n > 0);
  return `${prefixo}${indices.length ? Math.max(...indices) + 1 : 1}`;
}

function filtrarColecao(obj, prefixo) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const n = parseInt(String(k).replace(prefixo, ""), 10);
    if (Number.isFinite(n) && n > 0) out[k] = v;
  }
  return out;
}

export function registerCombatListener(sheet, html) {
  registrarAutoResizeCaracteristicas(html);
  registrarTooltipsDescricaoHabilidades(html);
  registrarEdicao(sheet, html, ".jk-create-habilidade-item", "click", async event => {
    event.preventDefault();
    event.stopPropagation();
    const categoria = String(event.currentTarget.dataset.category ?? "talento");
    const nomes = { talento: "Novo Talento", aptidao: "Nova Aptidão", especializacao: "Nova Habilidade", lendaria: "Nova Habilidade Lendária", melhoria: "Nova Melhoria", outra: "Nova Habilidade" };
    const [item] = await sheet.actor.createEmbeddedDocuments("Item", [{
      name: nomes[categoria] ?? "Nova Habilidade",
      type: "habilidade",
      system: { habilidade: { categoria } }
    }]);
    item?.sheet?.render(true);
  });

  html.find(".jk-edit-structured-item, .jk-structured-item-name").on("click", event => {
    event.preventDefault();
    event.stopPropagation();
    const id = String(event.currentTarget.dataset.itemId ?? "");
    sheet.actor.items.get(id)?.sheet?.render(true);
  });

  registrarEdicao(sheet, html, ".jk-delete-structured-item", "click", async event => {
    event.preventDefault();
    event.stopPropagation();
    const id = String(event.currentTarget.dataset.itemId ?? "");
    if (id) await sheet.actor.deleteEmbeddedDocuments("Item", [id]);
  });

  html.find(".jk-chat-structured-item").on("click", async event => {
    event.preventDefault();
    event.stopPropagation();
    const id = String(event.currentTarget.dataset.itemId ?? "");
    const item = sheet.actor.items.get(id);
    if (item) await enviarItemEstruturadoParaChat(sheet.actor, item);
  });

  registrarEdicao(sheet, html, ".jk-create-actor-item", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const itemType = event.currentTarget.dataset.itemType;
    if (!Object.hasOwn(NOMES_ITEM_PADRAO, itemType)) return;

    const [item] = await sheet.actor.createEmbeddedDocuments("Item", [{
      name: NOMES_ITEM_PADRAO[itemType],
      type: itemType
    }]);

    item?.sheet?.render(true);
  });

  html.find(".jk-edit-actor-item").on("click", event => {
    event.preventDefault();
    event.stopPropagation();

    const item = obterItemDoEvento(sheet.actor, event.currentTarget);
    item?.sheet?.render(true);
  });

  registrarOrdenacaoInventario(sheet, html);
  registrarOrdenacaoHabilidades(sheet, html);
  registrarMenuContextoInventario(sheet, html);
  registrarEdicao(sheet, html, ".jk-add-combat-row", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const { path, prefix } = event.currentTarget.dataset;
    if (!path || !prefix) return;

    const current = foundry.utils.getProperty(sheet.actor.system, path);
    const limpa = filtrarColecao(current, prefix);
    const key = gerarProximaChave(limpa, prefix);

    const novoItem = criarItemPadrao(prefix);
    if (prefix === "habilidade") {
      const ordens = Object.values(limpa)
        .map(item => Number(item?.ordem))
        .filter(Number.isFinite);
      novoItem.ordem = ordens.length ? Math.max(...ordens) + 1000 : (Object.keys(limpa).length + 1) * 1000;
    }

    await sheet.actor.update({
      [`system.${path}.${key}`]: novoItem
    });

    sheet.render(true);
  });

  registrarEdicao(sheet, html, ".jk-remove-combat-row", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const { path, key } = event.currentTarget.dataset;
    if (!path || !key) return;

    const prefix = extrairPrefixo(key);
    const current = foundry.utils.getProperty(sheet.actor.system, path);
    const limpa = filtrarColecao(current, prefix);

    const updateData = {
      [`system.${path}.-=${key}`]: null
    };

    const outrasChaves = Object.keys(limpa).filter(k => k !== key);
    if (outrasChaves.length === 0) {
      for (const k of Object.keys(current ?? {})) {
        if (k === key) continue;
        const n = parseInt(String(k).replace(prefix, ""), 10);
        if (!Number.isFinite(n) || n <= 0) {
          updateData[`system.${path}.-=${k}`] = null;
        }
      }
    }

    await sheet.actor.update(updateData);
    sheet.render(true);
  });

  html.find(".jk-toggle-description-row").on("click", event => {
    event.preventDefault();
    event.stopPropagation();

    const target = event.currentTarget.dataset.target;
    if (!target) return;

    html.find(`.jk-description-row[data-row="${target}"]`).toggleClass("is-open");
  });

  html.find(".jk-roll-habilidade").on("click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const key = event.currentTarget.dataset.key;
    if (!key) return;

    await enviarHabilidadeParaChat(sheet.actor, key);
  });

  registrarEdicao(sheet, html, ".jk-toggle-equipped", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const itemId = event.currentTarget.dataset.itemId;
    if (!itemId) return;

    const item = sheet.actor.items.get(itemId);
    if (!item) return;

    const categoria = obterCategoriaItem(item);
    if (categoria !== "equipamento" && categoria !== "arma") {
      ui.notifications?.warn("Apenas armas e equipamentos podem ser equipados ou desequipados por esta lista.");
      return;
    }

    const vaiEquipar = !Boolean(item.system?.equipado);
    const updates = [];

    if (vaiEquipar && categoria === "equipamento" && equipamentoEhVestimento(item)) {
      for (const outro of sheet.actor.items ?? []) {
        if (outro.id === item.id) continue;
        if (obterCategoriaItem(outro) !== "equipamento") continue;
        if (!equipamentoEhVestimento(outro)) continue;
        if (!outro.system?.equipado) continue;

        updates.push({ _id: outro.id, "system.equipado": false });
      }
    }

    updates.push({ _id: item.id, "system.equipado": vaiEquipar });
    await sheet.actor.updateEmbeddedDocuments("Item", updates);
  });

  registrarEdicao(sheet, html, ".jk-consume-ammo", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const itemId = event.currentTarget.dataset.itemId;
    if (!itemId) return;

    await consumirMunicaoOuRecurso(sheet.actor, itemId);
  });

  html.find(".jk-roll-weapon-attack").on("click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const itemId = event.currentTarget.dataset.itemId;
    if (!itemId) return;

    await rollWeaponAttack(sheet.actor, itemId);
  });

  registrarEdicao(sheet, html, ".jk-delete-actor-item", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const itemId = event.currentTarget.dataset.itemId;
    if (!itemId) return;

    await sheet.actor.deleteEmbeddedDocuments("Item", [itemId]);
  });
}

function obterItemDoEvento(actor, element) {
  const itemId = element?.dataset?.itemId ?? element?.closest?.("[data-item-id]")?.dataset?.itemId;
  return itemId ? actor.items.get(itemId) : null;
}

function registrarOrdenacaoInventario(sheet, html) {
  if (!podeEditarFicha(sheet)) return;
  let draggedRow = null;

  html.find(".jk-drag-item[draggable='true']").on("dragstart", event => {
    draggedRow = event.currentTarget.closest(".jk-inventory-row");
    if (!draggedRow) return;
    draggedRow.classList.add("is-dragging");
    event.originalEvent.dataTransfer.effectAllowed = "move";
    event.originalEvent.dataTransfer.setData("text/plain", draggedRow.dataset.itemId ?? "");
  });

  html.find(".jk-drag-item[draggable='true']").on("dragend", () => {
    draggedRow?.classList.remove("is-dragging");
    html.find(".jk-inventory-row").removeClass("is-drop-target");
    draggedRow = null;
  });

  html.find(".jk-inventory-row").on("dragover", event => {
    event.preventDefault();
    if (!draggedRow || draggedRow === event.currentTarget) return;
    if (draggedRow.closest("tbody") !== event.currentTarget.closest("tbody")) return;

    html.find(".jk-inventory-row").removeClass("is-drop-target");
    event.currentTarget.classList.add("is-drop-target");
    event.originalEvent.dataTransfer.dropEffect = "move";
  });

  html.find(".jk-inventory-row").on("drop", async event => {
    event.preventDefault();
    const targetRow = event.currentTarget;
    if (!draggedRow || draggedRow === targetRow) return;
    if (draggedRow.closest("tbody") !== targetRow.closest("tbody")) return;

    const tbody = targetRow.closest("tbody");
    const rect = targetRow.getBoundingClientRect();
    const inserirDepois = event.originalEvent.clientY > rect.top + rect.height / 2;
    targetRow.insertAdjacentElement(inserirDepois ? "afterend" : "beforebegin", draggedRow);

    const updates = [...tbody.querySelectorAll(".jk-inventory-row[data-item-id]")].map((row, index) => ({
      _id: row.dataset.itemId,
      sort: (index + 1) * 1000
    }));

    if (updates.length) await sheet.actor.updateEmbeddedDocuments("Item", updates);
  });
}


function registrarTooltipsDescricaoHabilidades(html) {
  const root = html?.[0];
  if (!root) return;

  const obterLimitesFicha = () => {
    const app = root.closest?.(".application, .window-app") ?? root;
    return app.getBoundingClientRect();
  };

  const removerTooltip = () => {
    document.querySelectorAll(".jk-floating-description-tooltip").forEach(el => el.remove());
  };

  html.find(".jk-description-button").on("mouseenter", event => {
    removerTooltip();

    const button = event.currentTarget;
    const description = String(button.dataset.description ?? "").trim() || "Sem descrição.";
    const bounds = obterLimitesFicha();
    const buttonRect = button.getBoundingClientRect();
    const margin = 10;

    const tooltip = document.createElement("div");
    tooltip.className = "jk-floating-description-tooltip";
    tooltip.textContent = description;

    // O tooltip precisa ficar no <body> para não ser recortado pela janela,
    // mas os tokens visuais (--jk-*) existem apenas dentro da ficha.
    // Copiamos os tokens resolvidos para preservar exatamente as mesmas
    // cores/tipografia do tooltip original.
    const tokenSource = root.closest?.(".jiujitsu-kaisen.sheet.actor") ?? root;
    const tokenStyles = getComputedStyle(tokenSource);
    for (const token of [
      "--jk-bg-section",
      "--jk-border-soft",
      "--jk-text-secondary",
      "--jk-text-muted",
      "--jk-radius-md",
      "--jk-font-body"
    ]) {
      const value = tokenStyles.getPropertyValue(token).trim();
      if (value) tooltip.style.setProperty(token, value);
    }

    document.body.appendChild(tooltip);

    const maxWidth = Math.max(220, Math.min(420, bounds.width - margin * 2));
    const maxHeight = Math.max(120, bounds.height - margin * 2);
    tooltip.style.maxWidth = `${maxWidth}px`;
    tooltip.style.maxHeight = `${maxHeight}px`;

    const tipRect = tooltip.getBoundingClientRect();

    let left = buttonRect.right - tipRect.width;
    left = Math.max(bounds.left + margin, Math.min(left, bounds.right - tipRect.width - margin));

    let top = buttonRect.top - tipRect.height - 8;
    if (top < bounds.top + margin) {
      top = buttonRect.bottom + 8;
    }
    top = Math.max(bounds.top + margin, Math.min(top, bounds.bottom - tipRect.height - margin));

    tooltip.style.left = `${Math.round(left)}px`;
    tooltip.style.top = `${Math.round(top)}px`;
  });

  html.find(".jk-description-button").on("mouseleave", removerTooltip);
  html.find(".jk-description-button").on("click", removerTooltip);
}

function registrarOrdenacaoHabilidades(sheet, html) {
  if (!podeEditarFicha(sheet)) return;
  let draggedRow = null;

  html.find(".jk-drag-ability[draggable='true']").on("dragstart", event => {
    draggedRow = event.currentTarget.closest(".jk-ability-row");
    if (!draggedRow) return;
    draggedRow.classList.add("is-dragging");
    event.originalEvent.dataTransfer.effectAllowed = "move";
    event.originalEvent.dataTransfer.setData("text/plain", draggedRow.dataset.abilityKey ?? "");
  });

  html.find(".jk-drag-ability[draggable='true']").on("dragend", () => {
    draggedRow?.classList.remove("is-dragging");
    html.find(".jk-ability-row").removeClass("is-drop-target");
    draggedRow = null;
  });

  html.find(".jk-ability-row").on("dragover", event => {
    event.preventDefault();
    if (!draggedRow || draggedRow === event.currentTarget) return;
    html.find(".jk-ability-row").removeClass("is-drop-target");
    event.currentTarget.classList.add("is-drop-target");
    event.originalEvent.dataTransfer.dropEffect = "move";
  });

  html.find(".jk-ability-row").on("drop", async event => {
    event.preventDefault();
    const targetRow = event.currentTarget;
    if (!draggedRow || draggedRow === targetRow) return;

    const draggedDescription = draggedRow.nextElementSibling?.classList?.contains("jk-description-row")
      ? draggedRow.nextElementSibling
      : null;
    const targetDescription = targetRow.nextElementSibling?.classList?.contains("jk-description-row")
      ? targetRow.nextElementSibling
      : null;
    const rect = targetRow.getBoundingClientRect();
    const inserirDepois = event.originalEvent.clientY > rect.top + rect.height / 2;

    if (inserirDepois) {
      (targetDescription ?? targetRow).insertAdjacentElement("afterend", draggedRow);
      if (draggedDescription) draggedRow.insertAdjacentElement("afterend", draggedDescription);
    } else {
      targetRow.insertAdjacentElement("beforebegin", draggedRow);
      if (draggedDescription) draggedRow.insertAdjacentElement("afterend", draggedDescription);
    }

    const updateData = {};
    [...targetRow.closest("tbody").querySelectorAll(".jk-ability-row[data-ability-key]")].forEach((row, index) => {
      updateData[`system.combate.habilidades.${row.dataset.abilityKey}.ordem`] = (index + 1) * 1000;
    });

    if (Object.keys(updateData).length) await sheet.actor.update(updateData);
  });
}

let fecharMenuInventario;

function registrarMenuContextoInventario(sheet, html) {
  const abrirMenu = event => {
    event.preventDefault();
    event.stopPropagation();
    fecharMenuInventario?.();

    const acionador = event.currentTarget;
    const item = obterItemDoEvento(sheet.actor, acionador);
    if (!item) return;

    const linha = acionador.closest(".jk-inventory-row");
    const nomeAtaque = linha?.querySelector(".jk-attack-menu-trigger");
    const menu = document.createElement("div");
    menu.className = "jk-inventory-context-menu";
    menu.dataset.jkTheme = acionador.closest(".jk-character-form")?.dataset.jkTheme ?? "light";
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", nomeAtaque ? "Opções do ataque" : "Opções do item");
    const editavel = podeEditarFicha(sheet);
    const editar = nomeAtaque
      ? '<button type="button" data-action="edit"><i class="fas fa-pen" aria-hidden="true"></i> ' + (editavel ? "Editar" : "Abrir") + "</button>"
      : "";
    const duplicar = editavel ? '<button type="button" data-action="duplicate"><i class="fas fa-copy" aria-hidden="true"></i> Duplicar</button>' : "";
    const excluir = editavel ? '<button type="button" data-action="delete" class="is-danger"><i class="fas fa-trash" aria-hidden="true"></i> Excluir</button>' : "";
    menu.innerHTML = `
      ${editar}
      ${duplicar}
      <button type="button" data-action="chat"><i class="fas fa-comment" aria-hidden="true"></i> Enviar ao chat</button>
      ${excluir}
    `;

    const controller = new AbortController();
    const fechar = () => {
      controller.abort();
      menu.remove();
      if (fecharMenuInventario === fechar) fecharMenuInventario = undefined;
    };
    fecharMenuInventario = fechar;

    menu.addEventListener("click", async menuEvent => {
      const action = menuEvent.target.closest("button")?.dataset?.action;
      if (!action) return;
      fechar();

      if (action === "edit") item.sheet?.render(true);
      if (action === "duplicate" && podeEditarFicha(sheet)) await duplicarItemDoAtor(sheet.actor, item);
      if (action === "chat") await enviarItemParaChat(sheet.actor, item);
      if (action === "delete" && podeEditarFicha(sheet)) {
        await sheet.actor.deleteEmbeddedDocuments("Item", [item.id]);
      }
    });

    document.body.appendChild(menu);
    const pointer = event.originalEvent ?? event;
    const origem = acionador.getBoundingClientRect();
    const porTeclado = !pointer.clientX && !pointer.clientY;
    const x = porTeclado ? origem.left : pointer.clientX;
    const y = porTeclado ? origem.bottom : pointer.clientY;
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;

    document.addEventListener("pointerdown", outsideEvent => {
      if (!menu.contains(outsideEvent.target)) fechar();
    }, { signal: controller.signal });
    document.addEventListener("keydown", keyEvent => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      fechar();
      nomeAtaque?.focus();
    }, { capture: true, signal: controller.signal });
    menu.querySelector("button")?.focus({ preventScroll: true });
  };

  html.find(".jk-inventory-row").on("contextmenu", abrirMenu);
  html.find(".jk-attack-menu-trigger").on("click", abrirMenu);
}

function registrarAutoResizeCaracteristicas(html) {
  const campos = html.find('textarea[data-auto-resize="true"]');

  campos.each((_index, element) => ajustarAlturaTextarea(element));

  campos.on("input", event => {
    ajustarAlturaTextarea(event.currentTarget);
  });
}

function ajustarAlturaTextarea(element) {
  if (!element) return;

  element.style.height = "auto";
  const alturaMinima = 44;
  const alturaConteudo = Math.max(alturaMinima, element.scrollHeight);
  element.style.height = `${alturaConteudo}px`;
}

async function duplicarItemDoAtor(actor, item) {
  const data = item.toObject();
  delete data._id;
  data.name = `${item.name} (Cópia)`;
  data.sort = Number(item.sort ?? 0) + 1;
  await actor.createEmbeddedDocuments("Item", [data]);
}

async function enviarItemEstruturadoParaChat(actor, item) {
  const descricao = String(item.system?.descricao ?? "").trim() || "Sem descrição.";
  let meta = "";
  if (item.type === "habilidade") {
    const h = item.system?.habilidade ?? {};
    meta = [h.tipo, Number(h.nivel) ? `Nível ${h.nivel}` : "", h.custo ? `Custo: ${h.custo}` : "", h.execucao ? `Execução: ${h.execucao}` : ""].filter(Boolean).join(" • ");
  } else if (item.type === "feitico") {
    const f = item.system?.feitico ?? {};
    meta = [`Nível ${Number(f.nivel) || 0}`, f.custoPE !== undefined ? `${Number(f.custoPE) || 0} PE` : "", f.conjuracao].filter(Boolean).join(" • ");
  } else if (item.type === "acao") {
    const a = item.system?.acao ?? {};
    meta = [a.tipo, a.execucao, a.custo].filter(Boolean).join(" • ");
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: item.type,
    content: `<div class="jk-item-chat-card"><h3>${escapeHtml(item.name)}</h3>${meta ? `<p><strong>${escapeHtml(meta)}</strong></p>` : ""}<div>${formatarDescricaoDeItemChat(descricao)}</div></div>`
  });
}

async function enviarItemParaChat(actor, item) {
  const descricao = item.system?.descricao?.trim?.() || "Sem descrição.";
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: item.type,
    content: `<div class="jk-item-chat-card"><h3>${escapeHtml(item.name)}</h3><div>${formatarDescricaoDeItemChat(descricao)}</div></div>`
  });
}

function criarItemPadrao(prefixo) {
  if (prefixo === "habilidade") {
    return { nome: "", ordem: 0, atual: 0, max: 0, custo: "", descricao: "" };
  }
  if (prefixo === "ataque") {
    return { nome: "", bonus: 0, dano: "", tipo: "" };
  }
  return { nome: "", quantidade: 1, peso: "", cargas: "", notas: "" };
}

async function consumirMunicaoOuRecurso(actor, itemId) {
  const item = actor.items.get(itemId);
  if (!item || obterCategoriaItem(item) !== "arma") return;

  const tipoConsumo = item.system?.arma?.consumivel ?? "";
  if (!tipoConsumo) {
    ui.notifications?.info("Esta arma não usa munição ou recurso.");
    return;
  }

  const atual = Number(item.system?.arma?.municaoAtual) || 0;
  if (atual <= 0) {
    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker({ actor }),
      content: "Você não tem munição."
    });
    return;
  }

  await item.update({ "system.arma.municaoAtual": Math.max(0, atual - 1) });
}

function equipamentoEhVestimento(item) {
  const tipoUso = item.system?.equipamento?.tipoUso;
  const tipo = normalizarTipoEquipamento(item.system?.equipamento?.tipo);
  return tipoUso === "vestido" || tipo === "uniforme";
}

function obterCategoriaItem(item) {
  return ["arma", "equipamento", "consumivel", "tesouro"].includes(item.type)
    ? item.type
    : item.system?.categoria;
}

async function enviarHabilidadeParaChat(actor, key) {
  const habilidade = foundry.utils.getProperty(actor.system, `combate.habilidades.${key}`);
  if (!habilidade) return;

  const nome = habilidade.nome?.trim() || "Habilidade";
  const descricao = habilidade.descricao?.trim() || "Sem descrição.";
  const descricaoProcessada = await processarInlineRolls(descricao, actor, deveExibirBotaoCura(descricao));

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: "Habilidade & Talento",
    content: `
      <details class="jk-ability-chat-details" open>
        <summary>${escapeHtml(nome)}</summary>
        <div>${descricaoProcessada}</div>
      </details>
    `
  });
}

async function processarInlineRolls(texto, actor, exibirBotaoCura = false) {
  const partes = [];
  const regex = /\[\[([^\]]+)\]\]/g;
  let ultimoIndice = 0;
  let match;

  while ((match = regex.exec(texto)) !== null) {
    partes.push(escapeHtml(texto.slice(ultimoIndice, match.index)));

    const formula = match[1].trim();
    partes.push(await renderizarInlineRoll(formula, actor, exibirBotaoCura));

    ultimoIndice = regex.lastIndex;
  }

  partes.push(escapeHtml(texto.slice(ultimoIndice)));

  return partes.join("").replace(/\n/g, "<br>");
}

async function renderizarInlineRoll(formula, actor, exibirBotaoCura = false) {
  try {
    const rollData = typeof actor.getRollData === "function" ? actor.getRollData() : actor.system;
    const roll = await new Roll(formula, rollData).evaluate();
    const dados = obterResultadosDados(roll);
    const tooltip = `${escapeHtml(formula)}${dados ? `: ${escapeHtml(dados)}` : ""}`;

    const healingButton = exibirBotaoCura
      ? ` <button type="button" class="jk-apply-healing" data-healing="${Number(roll.total) || 0}">Aplicar Cura</button>`
      : "";

    return `<span class="inline-roll" title="${tooltip}">${roll.total}</span>${healingButton}`;
  } catch (error) {
    console.warn("Jiujitsu Kaisen | Falha ao processar rolagem inline:", formula, error);
    return `<span title="Fórmula inválida">[[${escapeHtml(formula)}]]</span>`;
  }
}

function deveExibirBotaoCura(texto) {
  return /\b(curar|cura|cure|curativo|curativa|curativas|vida|pv)\b/i.test(String(texto ?? ""));
}

function obterResultadosDados(roll) {
  return roll.dice
    ?.flatMap(die => die.results?.map(result => result.result) ?? [])
    .filter(result => result !== undefined && result !== null)
    .join(" + ") ?? "";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}



