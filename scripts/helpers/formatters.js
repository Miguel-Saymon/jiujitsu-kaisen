const ELEMENTOS_DE_DESCRICAO = new Set([
  "a", "b", "blockquote", "br", "code", "dd", "div", "dl", "dt", "em",
  "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "li", "ol", "p",
  "pre", "s", "span", "strong", "sub", "sup", "table", "tbody", "td",
  "tfoot", "th", "thead", "tr", "u", "ul"
]);
const CONTEUDO_OMITIDO = new Set(["script", "style", "template", "iframe", "object"]);

export function formatarDescricaoDeItemChat(descricao) {
  const texto = String(descricao ?? "").trim();
  const origem = document.createElement("template");
  origem.innerHTML = texto;
  const saida = document.createElement("div");

  if (origem.content.children.length) {
    copiarDescricao(origem.content, saida);
    return saida.textContent.trim() ? saida.innerHTML : "<p>Sem descrição.</p>";
  }

  saida.textContent = texto || "Sem descrição.";
  return "<p>" + saida.innerHTML.replace(/\r?\n/g, "<br>") + "</p>";
}

function copiarDescricao(origem, destino) {
  for (const no of origem.childNodes) {
    if (no.nodeType === Node.TEXT_NODE) {
      destino.append(no.textContent);
      continue;
    }
    if (no.nodeType !== Node.ELEMENT_NODE || no.namespaceURI !== "http://www.w3.org/1999/xhtml") continue;
    if (no.classList.contains("secret") || CONTEUDO_OMITIDO.has(no.localName)) continue;

    if (!ELEMENTOS_DE_DESCRICAO.has(no.localName)) {
      copiarDescricao(no, destino);
      continue;
    }
    const elemento = document.createElement(no.localName);
    if (no.localName === "a" && no.hasAttribute("href")) {
      elemento.href = no.getAttribute("href");
      if (elemento.protocol === "https:" || elemento.protocol === "http:") {
        elemento.rel = "noopener noreferrer";
      } else {
        elemento.removeAttribute("href");
      }
    }
    copiarDescricao(no, elemento);
    destino.append(elemento);
  }
}
