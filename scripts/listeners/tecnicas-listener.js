import { podeEditarFicha, registrarEdicao } from "../helpers/permissoes.js";
import { formatarDescricaoDeItemChat } from "../helpers/formatters.js";
export function registerTecnicasListener(sheet, html) {
  const actor = sheet.actor;

  const preservarTecnicas = () => {
    const body = html.find(".sheet-body")[0];
    sheet._jkTecnicasReturnTab = "tecnicas";
    sheet._jkTecnicasScrollTop = body?.scrollTop ?? 0;
  };

  const atualizarColecao = async (path, colecao) => {
    preservarTecnicas();
    await actor.update({ [path]: colecao });
  };

  registrarEdicao(sheet, html, ".jk-tecnicas-atributo-select", "change", async event => {
    event.preventDefault();
    preservarTecnicas();

    const permitidos = new Set([
      "",
      "forca",
      "destreza",
      "constituicao",
      "inteligencia",
      "sabedoria",
      "presenca"
    ]);
    const atributo = String(event.currentTarget.value ?? "");

    if (!permitidos.has(atributo)) return;

    await actor.update({
      "system.tecnicas.perfil.atributoPrincipal": atributo
    });
  });

  registrarEdicao(sheet, html, ".jk-tecnicas-cd-outros", "change", async event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    preservarTecnicas();

    const path = event.currentTarget.name;
    if (![
      "system.tecnicas.perfil.cdTecnicaOutros",
      "system.tecnicas.perfil.cdAmaldicoadaOutros"
    ].includes(path)) return;

    await actor.update({ [path]: Number(event.currentTarget.value) || 0 });
  });

  registrarEdicao(sheet, html, '[name="system.tecnicas.especiais.expansao.tipo"]', "change", async event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    preservarTecnicas();

    // O tipo da Expansão participa de requisitos automáticos de Treinamentos.
    // Salvar explicitamente e renderizar garante que os alertas sejam
    // reavaliados tanto ao cumprir quanto ao deixar de cumprir o requisito.
    await actor.update({
      "system.tecnicas.especiais.expansao.tipo": String(event.currentTarget.value ?? "")
    });
  });

  registrarEdicao(sheet, html, ".jk-create-aptidao-item", "click", async event => {
    event.preventDefault();
    preservarTecnicas();
    const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Nova Aptidão", type: "habilidade", system: { habilidade: { categoria: "aptidao" } } }]);
    item?.sheet?.render(true);
  });

  registrarEdicao(sheet, html, ".jk-create-feitico-item", "click", async event => {
    event.preventDefault();
    preservarTecnicas();
    const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Novo Feitiço", type: "feitico" }]);
    item?.sheet?.render(true);
  });

  html.find(".jk-edit-tecnica-item").on("click", event => { event.preventDefault(); event.stopPropagation(); actor.items.get(String(event.currentTarget.dataset.itemId ?? ""))?.sheet?.render(true); });
  registrarEdicao(sheet, html, ".jk-remove-tecnica-item", "click", async event => { event.preventDefault(); event.stopPropagation(); const id=String(event.currentTarget.dataset.itemId ?? ""); if(id){ preservarTecnicas(); await actor.deleteEmbeddedDocuments("Item", [id]); } });
  html.find(".jk-chat-tecnica-item").on("click", async event => { event.preventDefault(); event.stopPropagation(); const item=actor.items.get(String(event.currentTarget.dataset.itemId ?? "")); if(item) await enviarItemTecnicaParaChat(actor,item); });

  registrarEdicao(sheet, html, ".jk-add-aptidao", "click", async event => {
    event.preventDefault();
    const lista = foundry.utils.deepClone(actor.system.tecnicas?.aptidoesLista ?? []);
    lista.push({
      id: foundry.utils.randomID(),
      nome: "Nova Aptidão",
      atual: 0,
      max: 0,
      custo: "",
      descricao: ""
    });
    await atualizarColecao("system.tecnicas.aptidoesLista", lista);
  });

  registrarEdicao(sheet, html, ".jk-edit-aptidao", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const id = event.currentTarget.dataset.id;
    const lista = foundry.utils.deepClone(actor.system.tecnicas?.aptidoesLista ?? []);
    const item = lista.find(entry => entry.id === id);
    if (!item) return;

    const editado = await editarAptidao(item);
    if (!editado) return;

    Object.assign(item, editado);
    await atualizarColecao("system.tecnicas.aptidoesLista", lista);
  });

  html.find(".jk-chat-aptidao").on("click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const id = event.currentTarget.dataset.id;
    const item = (actor.system.tecnicas?.aptidoesLista ?? []).find(entry => entry.id === id);
    if (item) await enviarAptidaoParaChat(actor, item);
  });

  registrarEdicao(sheet, html, ".jk-remove-aptidao", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const id = event.currentTarget.dataset.id;
    const lista = foundry.utils.deepClone(actor.system.tecnicas?.aptidoesLista ?? [])
      .filter(item => item.id !== id);
    await atualizarColecao("system.tecnicas.aptidoesLista", lista);
  });

  registrarEdicao(sheet, html, ".jk-add-feitico", "click", async event => {
    event.preventDefault();
    const lista = foundry.utils.deepClone(actor.system.tecnicas?.feiticosLista ?? []);
    lista.push({
      id: foundry.utils.randomID(),
      nome: "Novo Feitiço",
      nivel: 0,
      conjuracao: "",
      alcance: "",
      alvo: "",
      duracao: "",
      descricao: ""
    });
    await atualizarColecao("system.tecnicas.feiticosLista", lista);
  });

  registrarEdicao(sheet, html, ".jk-edit-feitico", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const id = event.currentTarget.dataset.id;
    const lista = foundry.utils.deepClone(actor.system.tecnicas?.feiticosLista ?? []);
    const item = lista.find(entry => entry.id === id);
    if (!item) return;

    const editado = await editarFeitico(item);
    if (!editado) return;

    Object.assign(item, editado);
    await atualizarColecao("system.tecnicas.feiticosLista", lista);
  });

  html.find(".jk-chat-feitico").on("click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const id = event.currentTarget.dataset.id;
    const item = (actor.system.tecnicas?.feiticosLista ?? []).find(entry => entry.id === id);
    if (item) await enviarFeiticoParaChat(actor, item);
  });

  registrarEdicao(sheet, html, ".jk-remove-feitico", "click", async event => {
    event.preventDefault();
    event.stopPropagation();

    const id = event.currentTarget.dataset.id;
    const lista = foundry.utils.deepClone(actor.system.tecnicas?.feiticosLista ?? [])
      .filter(item => item.id !== id);
    await atualizarColecao("system.tecnicas.feiticosLista", lista);
  });
  let structuredReorderData = null;

  if (!podeEditarFicha(sheet)) return;

  html.find(".jk-reorder-structured-handle").on("dragstart", event => {
    const handle = event.currentTarget;
    structuredReorderData = {
      id: String(handle.dataset.itemId ?? ""),
      type: String(handle.dataset.reorderType ?? ""),
      nivel: Number(handle.dataset.nivel ?? handle.closest(".jk-structured-tecnica-row")?.dataset.nivel ?? 0)
    };

    const nativeEvent = event.originalEvent ?? event;
    nativeEvent.dataTransfer?.setData("text/plain", JSON.stringify(structuredReorderData));
    if (nativeEvent.dataTransfer) nativeEvent.dataTransfer.effectAllowed = "move";
    handle.closest(".jk-structured-tecnica-row")?.classList.add("is-dragging");
  });

  html.find(".jk-reorder-structured-handle").on("dragend", event => {
    event.currentTarget.closest(".jk-structured-tecnica-row")?.classList.remove("is-dragging");
    html.find(".jk-structured-tecnica-row").removeClass("is-drop-target");
    structuredReorderData = null;
  });

  html.find(".jk-structured-tecnica-row").on("dragover", event => {
    if (!structuredReorderData) return;
    const row = event.currentTarget;
    const type = String(row.dataset.reorderType ?? "");
    if (type !== structuredReorderData.type) return;
    if (type === "feitico" && Number(row.dataset.nivel ?? 0) !== structuredReorderData.nivel) return;

    event.preventDefault();
    const nativeEvent = event.originalEvent ?? event;
    if (nativeEvent.dataTransfer) nativeEvent.dataTransfer.dropEffect = "move";
    row.classList.add("is-drop-target");
  });

  html.find(".jk-structured-tecnica-row").on("dragleave", event => {
    event.currentTarget.classList.remove("is-drop-target");
  });

  html.find(".jk-structured-tecnica-row").on("drop", async event => {
    event.preventDefault();
    const targetRow = event.currentTarget;
    targetRow.classList.remove("is-drop-target");
    if (!structuredReorderData) return;

    const type = String(targetRow.dataset.reorderType ?? "");
    const targetId = String(targetRow.dataset.itemId ?? "");
    if (!targetId || targetId === structuredReorderData.id || type !== structuredReorderData.type) return;
    if (type === "feitico" && Number(targetRow.dataset.nivel ?? 0) !== structuredReorderData.nivel) return;

    const sourceRow = html[0]?.querySelector(`.jk-structured-tecnica-row[data-item-id="${structuredReorderData.id}"]`);
    if (!sourceRow) return;

    const nativeEvent = event.originalEvent ?? event;
    const rect = targetRow.getBoundingClientRect();
    const inserirDepois = Number(nativeEvent.clientY) > rect.top + rect.height / 2;
    targetRow.insertAdjacentElement(inserirDepois ? "afterend" : "beforebegin", sourceRow);

    let rows = [];
    if (type === "aptidao") {
      rows = [...html[0].querySelectorAll('.jk-aptidoes-table .jk-structured-tecnica-row[data-reorder-type="aptidao"]')];
    } else {
      const grupo = targetRow.closest(".jk-feitico-grupo");
      rows = [...(grupo?.querySelectorAll('.jk-structured-tecnica-row[data-reorder-type="feitico"]') ?? [])];
    }

    const updates = rows.map((row, index) => ({
      _id: String(row.dataset.itemId),
      sort: (index + 1) * 1000
    }));

    if (updates.length) {
      preservarTecnicas();
      await actor.updateEmbeddedDocuments("Item", updates);
    }
  });

  let reorderData = null;

  html.find(".jk-reorder-row .jk-reorder-handle").on("dragstart", event => {
    const target = event.currentTarget;
    reorderData = {
      id: String(target.dataset.id ?? ""),
      type: String(target.dataset.reorderType ?? "")
    };

    const nativeEvent = event.originalEvent ?? event;
    nativeEvent.dataTransfer?.setData("text/plain", JSON.stringify(reorderData));
    if (nativeEvent.dataTransfer) nativeEvent.dataTransfer.effectAllowed = "move";

    target.closest(".jk-reorder-row")?.classList.add("is-dragging");
  });

  html.find(".jk-reorder-row .jk-reorder-handle").on("dragend", event => {
    event.currentTarget.closest(".jk-reorder-row")?.classList.remove("is-dragging");
    html.find(".jk-reorder-row").removeClass("is-drop-target");
    reorderData = null;
  });

  html.find(".jk-reorder-row").on("dragover", event => {
    if (!reorderData) return;
    if (String(event.currentTarget.dataset.reorderType ?? "") !== reorderData.type) return;

    event.preventDefault();
    const nativeEvent = event.originalEvent ?? event;
    if (nativeEvent.dataTransfer) nativeEvent.dataTransfer.dropEffect = "move";
    event.currentTarget.classList.add("is-drop-target");
  });

  html.find(".jk-reorder-row").on("dragleave", event => {
    event.currentTarget.classList.remove("is-drop-target");
  });

  html.find(".jk-reorder-row").on("drop", async event => {
    event.preventDefault();
    const targetRow = event.currentTarget;
    targetRow.classList.remove("is-drop-target");

    if (!reorderData) return;

    const type = String(targetRow.dataset.reorderType ?? "");
    const targetId = String(targetRow.dataset.id ?? "");
    if (!targetId || targetId === reorderData.id || type !== reorderData.type) return;

    if (type === "aptidao") {
      const lista = foundry.utils.deepClone(actor.system.tecnicas?.aptidoesLista ?? []);
      const sourceIndex = lista.findIndex(entry => entry.id === reorderData.id);
      const targetIndex = lista.findIndex(entry => entry.id === targetId);
      if (sourceIndex < 0 || targetIndex < 0) return;

      const [movido] = lista.splice(sourceIndex, 1);
      const novoTargetIndex = lista.findIndex(entry => entry.id === targetId);
      lista.splice(novoTargetIndex, 0, movido);
      await atualizarColecao("system.tecnicas.aptidoesLista", lista);
      return;
    }

    if (type === "feitico") {
      const lista = foundry.utils.deepClone(actor.system.tecnicas?.feiticosLista ?? []);
      const source = lista.find(entry => entry.id === reorderData.id);
      const target = lista.find(entry => entry.id === targetId);
      if (!source || !target) return;

      // Reorganização altera somente a ordem dentro do mesmo nível.
      if (Number(source.nivel) !== Number(target.nivel)) return;

      const sourceIndex = lista.findIndex(entry => entry.id === reorderData.id);
      lista.splice(sourceIndex, 1);
      const novoTargetIndex = lista.findIndex(entry => entry.id === targetId);
      lista.splice(novoTargetIndex, 0, source);
      await atualizarColecao("system.tecnicas.feiticosLista", lista);
    }
  });

}

async function enviarItemTecnicaParaChat(actor, item) {
  const descricao = String(item.system?.descricao ?? "").trim() || "Sem descrição.";
  let meta = "";
  if (item.type === "habilidade") { const h=item.system?.habilidade ?? {}; meta=[h.tipo, Number(h.nivel)?`Nível ${h.nivel}`:"", h.custo?`Custo: ${h.custo}`:""].filter(Boolean).join(" • "); }
  if (item.type === "feitico") { const f=item.system?.feitico ?? {}; meta=[`Nível ${Number(f.nivel)||0}`, `${Number(f.custoPE)||0} PE`, f.conjuracao].filter(Boolean).join(" • "); }
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({actor}), flavor: item.type === "feitico" ? "Feitiço" : "Aptidão Amaldiçoada", content: `<details class="jk-ability-chat-details" open><summary>${escapeHtml(item.name)}</summary>${meta?`<p><strong>${escapeHtml(meta)}</strong></p>`:""}<div>${formatarDescricaoDeItemChat(descricao)}</div></details>` });
}

async function editarAptidao(item) {
  return foundry.appv1.api.Dialog.prompt({
    title: "Editar Aptidão Amaldiçoada",
    content: `
      <form class="jk-tecnica-dialog-form">
        <div class="form-group">
          <label>Nome</label>
          <input name="nome" type="text" value="${escapeHtml(item.nome ?? "")}" />
        </div>
        <div class="jk-tecnica-dialog-grid">
          <div class="form-group">
            <label>Atual</label>
            <input name="atual" type="number" value="${Number(item.atual) || 0}" />
          </div>
          <div class="form-group">
            <label>Máx.</label>
            <input name="max" type="number" value="${Number(item.max) || 0}" />
          </div>
          <div class="form-group">
            <label>Custo</label>
            <input name="custo" type="text" value="${escapeHtml(item.custo ?? "")}" />
          </div>
        </div>
        <div class="form-group">
          <label>Descrição</label>
          <textarea name="descricao" rows="7">${escapeHtml(item.descricao ?? "")}</textarea>
        </div>
      </form>
    `,
    label: "Salvar",
    callback: dialogHtml => ({
      nome: String(dialogHtml.find('[name="nome"]').val() ?? "").trim() || "Aptidão",
      atual: Number(dialogHtml.find('[name="atual"]').val()) || 0,
      max: Number(dialogHtml.find('[name="max"]').val()) || 0,
      custo: String(dialogHtml.find('[name="custo"]').val() ?? "").trim(),
      descricao: String(dialogHtml.find('[name="descricao"]').val() ?? "").trim()
    }),
    rejectClose: false
  });
}

async function editarFeitico(item) {
  const nivelAtual = Math.max(0, Math.min(5, Number(item.nivel) || 0));
  const options = [0, 1, 2, 3, 4, 5]
    .map(nivel => `<option value="${nivel}" ${nivel === nivelAtual ? "selected" : ""}>Nível ${nivel}</option>`)
    .join("");

  return foundry.appv1.api.Dialog.prompt({
    title: "Editar Feitiço",
    content: `
      <form class="jk-tecnica-dialog-form">
        <div class="form-group">
          <label>Nome</label>
          <input name="nome" type="text" value="${escapeHtml(item.nome ?? "")}" />
        </div>
        <div class="jk-feitico-dialog-grid">
          <div class="form-group">
            <label>Nível</label>
            <select name="nivel">${options}</select>
          </div>
          <div class="form-group">
            <label>Conjuração</label>
            <input name="conjuracao" type="text" value="${escapeHtml(item.conjuracao ?? "")}" />
          </div>
          <div class="form-group">
            <label>Alcance</label>
            <input name="alcance" type="text" value="${escapeHtml(item.alcance ?? "")}" />
          </div>
          <div class="form-group">
            <label>Alvo</label>
            <input name="alvo" type="text" value="${escapeHtml(item.alvo ?? "")}" />
          </div>
          <div class="form-group">
            <label>Duração</label>
            <input name="duracao" type="text" value="${escapeHtml(item.duracao ?? "")}" />
          </div>
        </div>
        <div class="form-group">
          <label>Descrição</label>
          <textarea name="descricao" rows="7">${escapeHtml(item.descricao ?? "")}</textarea>
        </div>
      </form>
    `,
    label: "Salvar",
    callback: dialogHtml => ({
      nome: String(dialogHtml.find('[name="nome"]').val() ?? "").trim() || "Feitiço",
      nivel: Math.max(0, Math.min(5, Number(dialogHtml.find('[name="nivel"]').val()) || 0)),
      conjuracao: String(dialogHtml.find('[name="conjuracao"]').val() ?? "").trim(),
      alcance: String(dialogHtml.find('[name="alcance"]').val() ?? "").trim(),
      alvo: String(dialogHtml.find('[name="alvo"]').val() ?? "").trim(),
      duracao: String(dialogHtml.find('[name="duracao"]').val() ?? "").trim(),
      descricao: String(dialogHtml.find('[name="descricao"]').val() ?? "").trim()
    }),
    rejectClose: false
  });
}

async function enviarAptidaoParaChat(actor, item) {
  const nome = item.nome?.trim() || "Aptidão Amaldiçoada";
  const descricao = item.descricao?.trim() || "Sem descrição.";
  const detalhes = [
    `Atual: ${Number(item.atual) || 0}`,
    `Máx.: ${Number(item.max) || 0}`,
    item.custo ? `Custo: ${escapeHtml(item.custo)}` : null
  ].filter(Boolean).join(" · ");

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: "Aptidão Amaldiçoada",
    content: `
      <div class="jk-tecnica-chat-card">
        <h3>${escapeHtml(nome)}</h3>
        <div class="jk-tecnica-chat-meta">${detalhes}</div>
        <p>${formatarDescricao(descricao)}</p>
      </div>
    `
  });
}

async function enviarFeiticoParaChat(actor, item) {
  const nome = item.nome?.trim() || "Feitiço";
  const descricao = item.descricao?.trim() || "Sem descrição.";
  const nivel = Math.max(0, Math.min(5, Number(item.nivel) || 0));
  const custoPe = ({ 0: 0, 1: 2, 2: 5, 3: 8, 4: 12, 5: 20 })[nivel] ?? 0;

  const detalhes = [
    `Nível ${nivel}`,
    `${custoPe} PE`,
    item.conjuracao ? `Conjuração: ${escapeHtml(item.conjuracao)}` : null,
    item.alcance ? `Alcance: ${escapeHtml(item.alcance)}` : null,
    item.alvo ? `Alvo: ${escapeHtml(item.alvo)}` : null,
    item.duracao ? `Duração: ${escapeHtml(item.duracao)}` : null
  ].filter(Boolean).join(" · ");

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `Feitiço — Nível ${nivel}`,
    content: `
      <div class="jk-tecnica-chat-card">
        <h3>${escapeHtml(nome)}</h3>
        <div class="jk-tecnica-chat-meta">${detalhes}</div>
        <p>${formatarDescricao(descricao)}</p>
      </div>
    `
  });
}

function formatarDescricao(texto) {
  return escapeHtml(texto).replace(/\n/g, "<br>");
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}


