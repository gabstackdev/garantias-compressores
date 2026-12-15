// Catálogo de produtos: importa a lista do Excel e preenche código e nome. Carregue depois do script.js.
(() => {
  const CHAVE_CATALOGO = "garantias:catalogo";
  const MARCAS = ["Embraco", "Tecumseh", "Copeland", "Electrolux", "Danfoss"];
  let catalogo = [];
  let porCodigo = new Map();

  function indexar(lista) {
    catalogo = lista.map(({ c, n, m }) => ({
      codigo: c,
      nome: n,
      marca: m || "",
      _c: normalizar(c),
      _n: normalizar(n),
    }));
    porCodigo = new Map(catalogo.map((p) => [p._c, p]));
  }
  try {
    indexar(JSON.parse(localStorage.getItem(CHAVE_CATALOGO) || "[]"));
  } catch (erro) {
    indexar([]);
  }

  const marcaDe = (nome) =>
    MARCAS.find((m) => normalizar(nome).includes(normalizar(m))) || "";

  // ---------- preenchimento no formulário ----------
  const campoCodigo = form.elements.codProduto;
  const campoNome = form.elements.produto;
  const campoMarca = form.elements.marca;
  const listaCodigos = criar("datalist");
  const listaNomes = criar("datalist");
  listaCodigos.id = "catCodigos";
  listaNomes.id = "catNomes";
  document.body.append(listaCodigos, listaNomes);
  campoCodigo.setAttribute("list", "catCodigos");
  campoNome.setAttribute("list", "catNomes");

  const sugestao = (valor, rotulo) => {
    const o = criar("option");
    o.value = valor;
    o.label = rotulo;
    return o;
  };

  campoCodigo.addEventListener("input", () => {
    const q = normalizar(campoCodigo.value).trim();
    const achados = q
      ? catalogo.filter((p) => p._c.startsWith(q)).slice(0, 15)
      : [];
    listaCodigos.replaceChildren(
      ...achados.map((p) => sugestao(p.codigo, p.nome)),
    );
  });

  campoCodigo.addEventListener("change", () => {
    const p = porCodigo.get(normalizar(campoCodigo.value).trim());
    if (!p) return;
    campoNome.value = p.nome;
    if (p.marca) campoMarca.value = p.marca;
  });

  campoNome.addEventListener("input", () => {
    const palavras = normalizar(campoNome.value).split(/\s+/).filter(Boolean);
    const achados = palavras.length
      ? catalogo
          .filter((p) => palavras.every((w) => p._n.includes(w)))
          .slice(0, 15)
      : [];
    listaNomes.replaceChildren(
      ...achados.map((p) => sugestao(p.nome, `Cód. ${p.codigo}`)),
    );
    const exato = catalogo.find((p) => p.nome === campoNome.value); // escolheu uma sugestão
    if (!exato) return;
    campoCodigo.value = exato.codigo;
    if (exato.marca) campoMarca.value = exato.marca;
  });

  // ---------- leitura do CSV (separador ; , ou tab; aspas) ----------
  function lerCSV(texto) {
    const primeira = texto.split(/\r?\n/, 1)[0];
    const sep = [";", "\t", ","]
      .map((s) => [s, primeira.split(s).length])
      .sort((a, b) => b[1] - a[1])[0][0];
    const saida = [];
    let linha = [];
    let campo = "";
    let aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (aspas) {
        if (ch === '"' && texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else if (ch === '"') aspas = false;
        else campo += ch;
      } else if (ch === '"') aspas = true;
      else if (ch === sep) {
        linha.push(campo);
        campo = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && texto[i + 1] === "\n") i++;
        linha.push(campo);
        campo = "";
        if (linha.some((c) => c.trim())) saida.push(linha);
        linha = [];
      } else campo += ch;
    }
    linha.push(campo);
    if (linha.some((c) => c.trim())) saida.push(linha);
    return saida;
  }

  // ---------- janela "Produtos" ----------
  document.head.append(
    criar(
      "style",
      ".cat-caixa { width: min(520px, calc(100% - 32px)); } .cat-campos { display: flex; flex-direction: column; gap: 12px; margin-top: 12px; }",
    ),
  );

  const opcao = (valor, texto) => {
    const o = criar("option", texto);
    o.value = valor;
    return o;
  };
  const rotulo = (nome, controle) => {
    const r = criar("label", nome);
    r.append(controle);
    return r;
  };

  const resumo = criar("p");
  const arquivo = criar("input");
  arquivo.type = "file";
  arquivo.accept = ".csv,.txt";
  const colCodigo = criar("select");
  const colNome = criar("select");
  const colMarca = criar("select");
  const filtroTexto = criar("input");
  filtroTexto.placeholder = "Ex.: compressor (vazio importa tudo)";
  const exemplo = criar("p");
  const importar = criar("button", "Importar produtos", "btn primario");
  const apagar = criar("button", "Apagar catálogo", "btn perigo");
  const fecharBotao = criar("button", "Fechar", "btn");
  const colunas = criar("div", undefined, "cat-campos");
  colunas.hidden = true;
  colunas.append(
    rotulo("Coluna do código", colCodigo),
    rotulo("Coluna do nome do produto", colNome),
    rotulo("Coluna da marca (opcional)", colMarca),
    rotulo("Importar só nomes que contenham (opcional)", filtroTexto),
    exemplo,
    importar,
  );
  const botoes = criar("div", undefined, "aviso-botoes");
  botoes.append(apagar, fecharBotao);

  const caixa = criar("dialog", undefined, "aviso-caixa cat-caixa");
  caixa.append(
    criar("h2", "Catálogo de produtos"),
    resumo,
    criar(
      "p",
      "No Excel, use Salvar como → CSV UTF-8 e escolha o arquivo abaixo. Importar troca o catálogo anterior.",
    ),
    rotulo("Planilha (CSV)", arquivo),
    colunas,
    botoes,
  );
  document.body.append(caixa);
  fecharBotao.onclick = () => caixa.close();

  function atualizarResumo() {
    resumo.textContent = catalogo.length
      ? `${catalogo.length} produtos no catálogo.`
      : "Nenhum produto importado ainda.";
    apagar.hidden = !catalogo.length;
  }

  let linhasCSV = [];
  const mostrarExemplo = () => {
    const l = linhasCSV[1] || [];
    exemplo.textContent = `Exemplo da primeira linha: ${l[colCodigo.value] ?? ""} — ${l[colNome.value] ?? ""}`;
  };
  [colCodigo, colNome].forEach((s) => {
    s.onchange = mostrarExemplo;
  });

  arquivo.onchange = async () => {
    const f = arquivo.files[0];
    if (!f) return;
    const bytes = await f.arrayBuffer();
    let texto;
    try {
      texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch (erro) {
      texto = new TextDecoder("windows-1252").decode(bytes);
    }
    linhasCSV = lerCSV(texto.replace(/^\uFEFF/, ""));
    if (linhasCSV.length < 2) {
      colunas.hidden = true;
      avisar({
        titulo: "Planilha vazia",
        texto:
          "Não encontrei produtos nesse arquivo. Confira se salvou em CSV.",
      });
      return;
    }
    const cab = linhasCSV[0];
    [colCodigo, colNome, colMarca].forEach((s) => s.replaceChildren());
    cab.forEach((nome, i) => {
      const t = nome.trim() || `Coluna ${i + 1}`;
      [colCodigo, colNome, colMarca].forEach((s) =>
        s.append(opcao(String(i), t)),
      );
    });
    colMarca.prepend(opcao("", "(nenhuma: detectar pelo nome)"));
    const achar = (re, ignorar) =>
      cab.findIndex((t, k) => k !== ignorar && re.test(normalizar(t)));
    const iCodigo = Math.max(achar(/cod/, -1), 0);
    colCodigo.value = String(iCodigo);
    colNome.value = String(
      Math.max(achar(/descr|nome|produto/, iCodigo), iCodigo === 0 ? 1 : 0),
    );
    colMarca.value = "";
    mostrarExemplo();
    colunas.hidden = false;
  };

  importar.onclick = async () => {
    const iCodigo = Number(colCodigo.value);
    const iNome = Number(colNome.value);
    const iMarca = colMarca.value === "" ? -1 : Number(colMarca.value);
    const so = normalizar(filtroTexto.value).trim();
    const unicos = new Map();
    linhasCSV.slice(1).forEach((l) => {
      const c = (l[iCodigo] || "").trim();
      const n = (l[iNome] || "").trim();
      if (!c || !n || (so && !normalizar(n).includes(so))) return;
      unicos.set(normalizar(c), {
        c,
        n,
        m: (iMarca >= 0 ? (l[iMarca] || "").trim() : "") || marcaDe(n),
      });
    });
    const lista = [...unicos.values()];
    if (!lista.length) {
      avisar({
        titulo: "Nada para importar",
        texto: "Confira as colunas escolhidas e o filtro de nomes.",
      });
      return;
    }
    try {
      localStorage.setItem(CHAVE_CATALOGO, JSON.stringify(lista));
    } catch (erro) {
      avisar({
        titulo: "Lista grande demais",
        texto:
          'Use o filtro de nomes (por exemplo, "compressor") para importar menos produtos.',
      });
      return;
    }
    indexar(lista);
    atualizarResumo();
    colunas.hidden = true;
    arquivo.value = "";
    avisar({
      titulo: "Catálogo importado",
      texto: `${lista.length} produtos prontos para preencher o cadastro.`,
    });
  };

  apagar.onclick = async () => {
    const ok = await avisar({
      titulo: "Apagar o catálogo?",
      texto: "Os produtos importados serão removidos. As garantias não mudam.",
      acao: "Apagar",
      cancelar: true,
      perigo: true,
    });
    if (!ok) return;
    try {
      localStorage.removeItem(CHAVE_CATALOGO);
    } catch (erro) {
      /* sem acesso ao armazenamento */
    }
    indexar([]);
    atualizarResumo();
  };

  const botaoProdutos = criar("button", "Produtos", "btn");
  botaoProdutos.onclick = () => {
    atualizarResumo();
    caixa.showModal();
  };
  $("restaurarBtn").before(botaoProdutos);
})();
