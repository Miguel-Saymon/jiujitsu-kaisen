import { podeAtualizar, podeEditarFicha } from "../helpers/permissoes.js";
import { obterEspecializacao } from "../helpers/especializacoes.js";

// Livro, pp. 49, 63–64, 78–79, 90, 102 e 114. IDs da coleção entregue com o sistema.
const CLASSES = {
  lutador: { oficios: 1, fisica: true, extras: 3, bases: ["k3TTuvJMgVXizqHs", "dLGFxXbkVOaSplVx"] },
  especialistaCombate: { oficios: 2, fisica: true, extras: 3, bases: ["5KzRyDNEXX1bt4rK", "rhGlwQQ7BC4Q8JzT"] },
  especialistaTecnica: { oficios: 2, fixas: ["feiticaria", "ocultismo"], extras: 2, bases: ["xqqbag3dIsasv8yb", "fPQub32Tnvm7L1F1"] },
  controlador: { oficios: 1, fixas: ["percepcao", "persuasao"], extras: 2, bases: ["FjFzzbPX7M4HlBxb"] },
  suporte: { oficios: 2, fixas: ["medicina", "prestidigitacao"], extras: 3, bases: ["CZwybPr6vd282Wpu"] },
  restringido: { oficios: 1, ambas: true, extras: 4, bases: ["yJ6dpu2KtS8zwjcM"] }
};

const importacoes = new WeakSet();

export function registrarGanhosIniciais(sheet, html) {
  if (!podeEditarFicha(sheet)) return;
  const actor = sheet.actor;
  html.find(".jk-escolher-treinos-iniciais").on("click", () => escolherTreinos(actor));
  html.find(".jk-importar-bases-especializacao").on("click", event =>
    trazerBases(actor, event.currentTarget.dataset.especializacao));
}

function escolherTreinos(actor) {
  if (!podeAtualizar(actor)) return;
  const inicial = actor.system.progressao?.niveis?.find(entrada => entrada.nivel === 1);
  const classe = CLASSES[inicial?.especializacao];
  if (!classe || inicial.treinosIniciaisDefinidos) return;
  const pericias = actor.system.pericias ?? {};
  const oficios = Object.keys(pericias).filter(chave => /^oficio\d*$/i.test(chave)).slice(0, classe.oficios);
  const fixas = [...(classe.fixas ?? []), ...oficios];
  const opcoes = Object.entries(pericias).filter(([chave]) => !fixas.includes(chave)
    && !/^oficio\d*$/i.test(chave) && (!classe.ambas || chave !== "feiticaria"));
  const resistencias = classe.fisica || classe.ambas
    ? { fortitude: "Fortitude", reflexos: "Reflexos" } : { astucia: "Astúcia", vontade: "Vontade" };
  const esc = foundry.utils.escapeHTML;
  const campoFisico = classe.fisica
    ? '<label>Perícia da especialização <select name="fisica"><option value="atletismo">Atletismo</option><option value="acrobacia">Acrobacia</option></select></label>'
    : "";
  const campoResistencia = classe.ambas ? "<p>Fortitude e Reflexos são concedidos.</p>"
    : `<label>Resistência <select name="resistencia">${Object.entries(resistencias)
      .map(([key, label]) => `<option value="${key}">${label}</option>`).join("")}</select></label>`;

  new foundry.appv1.api.Dialog({
    title: "Treinamentos iniciais",
    content: `<form>
      ${fixas.length ? `<p>Perícias concedidas: ${fixas.map(chave => esc(pericias[chave]?.nome ?? chave)).join(", ")}.</p>` : ""}
      ${campoFisico}${campoResistencia}
      <p>Marque ${classe.extras} perícias adicionais.</p>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px">
        ${opcoes.map(([chave, pericia]) => `<label><input type="checkbox" name="extra" value="${esc(chave)}"> ${esc(pericia.nome ?? chave)}</label>`).join("")}
      </div>
    </form>`,
    buttons: {
      aplicar: {
        label: "Aplicar treinamentos",
        callback: async html => {
          if (!podeAtualizar(actor)) return false;
          const niveis = foundry.utils.deepClone(actor.system.progressao?.niveis ?? []);
          const nivel = niveis.find(entrada => entrada.nivel === 1);
          if (!nivel || nivel.especializacao !== inicial.especializacao || nivel.treinosIniciaisDefinidos) return false;
          const form = html[0].querySelector("form");
          const escolhida = form.elements.fisica?.value;
          const extras = Array.from(form.querySelectorAll('[name="extra"]:checked'), input => input.value);
          const r = classe.ambas ? Object.keys(resistencias) : [form.elements.resistencia.value];
          if (extras.length !== classe.extras || extras.includes(escolhida) ||
            extras.some(chave => !opcoes.some(([opcao]) => opcao === chave)) ||
            (escolhida && !["atletismo", "acrobacia"].includes(escolhida)) ||
            r.some(chave => !Object.hasOwn(resistencias, chave))) {
            ui.notifications.warn("Confira o número de escolhas e evite repetir a perícia da especialização.");
            return false;
          }
          const escolhidas = [...fixas, escolhida, ...extras].filter(Boolean);
          const novasPericias = escolhidas.filter(chave => !actor.system.pericias?.[chave]?.treinado);
          const novasResistencias = r.filter(chave => !actor.system.combate?.testesResistencia?.[chave]?.treino);
          nivel.treinosIniciaisDefinidos = true;
          nivel.treinosConcedidos = { pericias: novasPericias, resistencias: novasResistencias, campoPericia: "treinado" };
          const changes = { "system.progressao.niveis": niveis };
          for (const chave of novasPericias) changes[`system.pericias.${chave}.treinado`] = true;
          for (const chave of novasResistencias) changes[`system.combate.testesResistencia.${chave}.treino`] = true;
          await actor.update(changes);
        }
      },
      cancelar: { label: "Cancelar" }
    },
    default: "aplicar"
  }).render(true);
}

export function removerTreinosConcedidos(nivel, changes) {
  const campo = nivel?.treinosConcedidos?.campoPericia === "treinado" ? "treinado" : "treino";
  for (const chave of nivel?.treinosConcedidos?.pericias ?? []) changes[`system.pericias.${chave}.${campo}`] = false;
  for (const chave of nivel?.treinosConcedidos?.resistencias ?? []) changes[`system.combate.testesResistencia.${chave}.treino`] = false;
}

async function trazerBases(actor, especializacao) {
  const classe = obterEspecializacao(especializacao);
  const ids = CLASSES[especializacao]?.bases;
  if (!classe || !ids?.length || importacoes.has(actor)) return;
  const temClasse = () => actor.system.progressao?.niveis?.some(nivel => nivel.especializacao === especializacao);
  const pack = game.packs.get("jiujitsu-kaisen.habilidades-especializacao");
  if (!pack || !temClasse()) return;
  importacoes.add(actor);
  try {
    const documentos = await Promise.all(ids.map(id => pack.getDocument(id)));
    if (!temClasse() || !podeAtualizar(actor)) return;
    if (documentos.some(doc => !doc || doc.type !== "habilidade")) {
      ui.notifications.warn("Não foi possível localizar todas as habilidades-base desta especialização.");
      return;
    }
    const dados = documentos.filter(doc => !actor.items.some(item =>
      item.getFlag("jiujitsu-kaisen", "origemCompendio") === doc.uuid || (item.type === doc.type && item.name === doc.name)
    )).map(doc => {
      const source = doc.toObject();
      delete source._id;
      delete source.folder;
      return { ...source, flags: { ...source.flags, "jiujitsu-kaisen": {
        ...source.flags?.["jiujitsu-kaisen"], origemCompendio: doc.uuid
      } } };
    });
    if (!dados.length) {
      ui.notifications.info("As habilidades-base desta especialização já estão na ficha.");
      return;
    }
    await actor.createEmbeddedDocuments("Item", dados);
    ui.notifications.info(`Habilidades-base de ${classe.nome} copiadas para a ficha.`);
  } catch (erro) {
    ui.notifications.error("Não foi possível copiar as habilidades-base.");
    console.error(erro);
  } finally {
    importacoes.delete(actor);
  }
}
