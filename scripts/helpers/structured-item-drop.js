import { podeAtualizar } from "./permissoes.js";
import { aplicarAjustesCadastro } from "../items/normalizar-item.js";

const TIPOS_SUPORTADOS = new Set([
  "arma", "equipamento", "consumivel", "tesouro", "habilidade", "feitico", "acao"
]);

export async function importarItemSoltoNoActor(actor, data) {
  if (data?.type !== "Item" || !podeAtualizar(actor)) return null;

  const ItemClass = CONFIG.Item?.documentClass ?? foundry.documents.Item;
  const item = await ItemClass.fromDropData(data);
  const tipo = item?.type === "item" ? item.system?.categoria : item?.type;
  if (!item || !TIPOS_SUPORTADOS.has(tipo) || !podeAtualizar(actor)) return null;

  // Um Item que já pertence ao mesmo Actor não deve ser duplicado.
  if (item.parent === actor || (actor.uuid && item.parent?.uuid === actor.uuid)) return item;

  const source = aplicarAjustesCadastro(foundry.utils.deepClone(item.toObject()));
  source.type = tipo;
  delete source._id;
  delete source.folder;
  source.sort = 0;
  if (item.pack) {
    source.flags ??= {};
    source.flags["jiujitsu-kaisen"] ??= {};
    source.flags["jiujitsu-kaisen"].origemCompendio = item.uuid;
  }

  const [criado] = await actor.createEmbeddedDocuments("Item", [source]);
  return criado ?? null;
}

