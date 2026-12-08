export function podeAtualizar(documento) {
  return Boolean(game.user && documento?.canUserModify(game.user, "update"));
}

export function podeEditarFicha(sheet) {
  return sheet.isEditable && podeAtualizar(sheet.document);
}

export function registrarEdicao(sheet, html, seletor, evento, listener) {
  const controles = html.find(seletor);
  if (!podeEditarFicha(sheet)) {
    controles.filter("button, input, textarea, select").prop("disabled", true);
    controles.filter("[draggable]").attr("draggable", "false");
    return;
  }
  controles.on(evento, event => {
    if (!podeEditarFicha(sheet)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    return listener(event);
  });
}
