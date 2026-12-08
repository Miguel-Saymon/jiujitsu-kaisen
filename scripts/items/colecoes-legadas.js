export function obterChaveLegada(path, chave, entrada, lista = true) {
  const id = lista ? entrada?.id ?? entrada?._id : chave;
  return id ? `${path}:${id}` : null;
}

export function obterChavesConvertidas(items) {
  return new Set(Array.from(items ?? [], item => item.getFlag?.("jiujitsu-kaisen", "chaveLegada")).filter(Boolean));
}

export function filtrarRegistrosLegados(lista, path, chaves) {
  const array = Array.isArray(lista);
  return Object.fromEntries(Object.entries(lista ?? {}).filter(([chave, entrada]) =>
    !chaves.has(obterChaveLegada(path, chave, entrada, array))));
}
