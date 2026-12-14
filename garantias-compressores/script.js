const CHAVE_DADOS = "garantias:v1";
const CHAVE_BACKUP = "garantias:ultimoBackup";
const STATUS = {
  analise: "Em análise",
  aguardando: "Aguardando fabricante",
  trocado: "Trocado",
  recusado: "Recusado",
};
const PRAZO_DIAS = 15; // acima disso, a pendência aparece como atrasada
const TIPOS = ["Troca", "Venda", "Devolução", "Remessa"];
const CAMPOS = [
  "pedido",
  "codCliente",
  "cliente",
  "codProduto",
  "produto",
  "marca",
  "serie",
  "venda",
  "retorno",
  "motivo",
  "ordem",
  "status",
  "obs",
];

const $ = (id) => document.getElementById(id);
const form = $("form");

let podeSalvar = true;
let garantias = carregar();
let editando = null; // id da garantia aberta
let filtro = "todas";
let alterado = false;

// ---------- armazenamento ----------
function carregar() {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_DADOS) || "[]");
    if (!Array.isArray(lista)) throw new Error("formato inválido");
    return lista;
  } catch (erro) {
    podeSalvar = false; // não sobrescreve o que não conseguiu ler
    avisar({
      titulo: "Erro ao ler os dados",
      texto: "Nada será gravado, para não apagar o que já existe.",
    });
    return [];
  }
}

function gravar(lista) {
  if (!podeSalvar) return false;
  try {
    localStorage.setItem(CHAVE_DADOS, JSON.stringify(lista));
    garantias = lista;
    return true;
  } catch (erro) {
    avisar({
      titulo: "Não foi possível salvar",
      texto: "O armazenamento do navegador pode estar cheio ou bloqueado.",
    });
    return false;
  }
}

// ---------- utilidades ----------
const normalizar = (t) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const dataBR = (d) => (d ? d.split("-").reverse().join("/") : "—");
const hoje = () => new Date().toLocaleDateString("en-CA"); // AAAA-MM-DD no horário local

// Dias desde o retorno. null = garantia já resolvida ou sem data de retorno.
const pendente = (g) => g.status === "analise" || g.status === "aguardando";
function diasParado(g) {
  if (!pendente(g) || !g.retorno) return null;
  return Math.max(
    0,
    Math.round((new Date(hoje()) - new Date(g.retorno)) / 86400000),
  );
}
const textoDias = (d) => (d === 1 ? "1 dia" : `${d} dias`);
// Pendentes primeiro (as mais antigas no topo), depois as resolvidas
const prioridade = (g) => (pendente(g) ? (diasParado(g) ?? -1) : -2);

function criar(tag, texto, classe) {
  const el = document.createElement(tag);
  if (texto !== undefined) el.textContent = texto;
  if (classe) el.className = classe;
  return el;
}

// Chave de acesso: 44 posições; o CNPJ pode ter letras. Dígito verificador em módulo 11.
function chaveValida(chave) {
  if (!/^\d{6}[0-9A-Z]{12}\d{26}$/.test(chave)) return false;
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) {
    soma += (chave.charCodeAt(i) - 48) * peso;
  }
  const resto = soma % 11;
  return Number(chave[43]) === (resto < 2 ? 0 : 11 - resto);
}

// ---------- avisos (no lugar do alert/confirm do navegador) ----------
document.head.append(
  criar(
    "style",
    `
  .aviso-caixa { width: min(400px, calc(100% - 32px)); padding: 24px; border: 0; border-radius: 14px; color: var(--texto); box-shadow: 0 20px 60px rgb(0 0 0 / .3); }
  .aviso-caixa::backdrop { background: rgb(20 40 61 / .55); }
  .aviso-caixa p { margin: 0 0 20px; color: var(--suave); line-height: 1.5; }
  .aviso-botoes { display: flex; justify-content: flex-end; gap: 10px; }
  .aviso-perigo { background: #b3261e; border-color: #b3261e; color: #fff; }
`,
  ),
);

// Devolve true se a pessoa confirmar; Cancelar ou Esc devolvem false
function avisar({
  titulo,
  texto,
  acao = "Entendi",
  cancelar = false,
  perigo = false,
}) {
  return new Promise((resolver) => {
    const caixa = criar("dialog", undefined, "aviso-caixa");
    const botoes = criar("div", undefined, "aviso-botoes");
    if (cancelar) {
      const nao = criar("button", "Cancelar", "btn");
      nao.onclick = () => caixa.close();
      botoes.append(nao);
    }
    const sim = criar(
      "button",
      acao,
      perigo ? "btn aviso-perigo" : "btn primario",
    );
    sim.onclick = () => caixa.close("sim");
    botoes.append(sim);
    caixa.append(criar("h2", titulo), criar("p", texto), botoes);
    caixa.onclose = () => {
      caixa.remove();
      resolver(caixa.returnValue === "sim");
    };
    document.body.append(caixa);
    caixa.showModal();
  });
}

// ---------- tabela ----------
function desenhar() {
  const termo = normalizar($("busca").value).trim();
  const semEspacos = termo.replace(/\s/g, "");

  const achadas = garantias.filter((g) => {
    const texto = normalizar(
      [
        ...CAMPOS.map((c) => g[c]),
        dataBR(g.venda),
        dataBR(g.retorno),
        ...(g.chaves || []).map((c) => c.chave),
      ].join(" | "),
    );
    return (
      !termo ||
      texto.includes(termo) ||
      (/^\d{12,}$/.test(semEspacos) && texto.includes(semEspacos))
    );
  });

  const botoes = [["todas", "Todas"], ...Object.entries(STATUS)].map(
    ([valor, nome]) => {
      const total = achadas.filter(
        (g) => valor === "todas" || g.status === valor,
      ).length;
      const botao = criar(
        "button",
        `${nome} ${total}`,
        filtro === valor ? "btn ativo" : "btn",
      );
      botao.onclick = () => {
        filtro = valor;
        desenhar();
      };
      return botao;
    },
  );
  $("filtros").replaceChildren(...botoes);

  const visiveis = achadas
    .filter((g) => filtro === "todas" || g.status === filtro)
    .sort((a, b) => prioridade(b) - prioridade(a));
  $("linhas").replaceChildren(...visiveis.map(linha));
  $("vazio").hidden = visiveis.length > 0;
  $("vazio").textContent = garantias.length
    ? "Nenhuma garantia encontrada. Confira a busca ou o filtro."
    : "Nenhuma garantia ainda. Clique em “Nova garantia” para cadastrar.";
}

function linha(g) {
  const tr = criar("tr", undefined, g.id === editando ? "selecionada" : "");
  const celula = (texto, detalhe) => {
    const td = criar("td", texto || "—");
    if (detalhe) td.append(criar("small", detalhe));
    tr.append(td);
    return td;
  };

  const abrirBotao = criar("button", g.pedido); // permite abrir pelo teclado
  celula("").replaceChildren(abrirBotao);
  celula(g.cliente, g.codCliente && `Cód. ${g.codCliente}`);
  celula(
    g.produto,
    [g.codProduto && `Cód. ${g.codProduto}`, g.marca]
      .filter(Boolean)
      .join(", "),
  );
  celula(dataBR(g.venda), dataBR(g.retorno));
  celula(g.motivo);
  celula(g.ordem);
  const status = celula("");
  status.replaceChildren(criar("span", STATUS[g.status], `status ${g.status}`));
  const dias = diasParado(g);
  if (dias > PRAZO_DIAS) {
    const aviso = criar("small");
    aviso.append(
      criar("span", `Atrasada: ${textoDias(dias)}`, "status recusado"),
    );
    status.append(aviso);
  } else if (dias !== null) {
    status.append(criar("small", `há ${textoDias(dias)}`));
  } else if (pendente(g)) {
    status.append(criar("small", "sem data de retorno"));
  }
  tr.onclick = () => verDetalhes(g);
  return tr;
}

// ---------- formulário ----------
async function podeDescartar() {
  return (
    !alterado ||
    avisar({
      titulo: "Descartar alterações?",
      texto: "O que você digitou ainda não foi salvo.",
      acao: "Descartar",
      cancelar: true,
      perigo: true,
    })
  );
}

async function abrir(g) {
  if (!(await podeDescartar())) return;
  editando = g ? g.id : null;
  form.reset();
  CAMPOS.forEach((c) => {
    if (g) form.elements[c].value = g[c] || "";
  });
  $("chaves").replaceChildren();
  (g?.chaves?.length ? g.chaves : [{}]).forEach(adicionarChave);
  $("tituloForm").textContent = g ? g.cliente : "Nova garantia";
  $("excluir").hidden = !g;
  $("painel").hidden = false;
  alterado = false;
  desenhar();
  form.elements.pedido.focus();
}

function fechar() {
  $("painel").hidden = true;
  editando = null;
  alterado = false;
  desenhar();
}

function adicionarChave({ tipo = "Troca", chave = "" } = {}) {
  const bloco = criar("div", undefined, "chave");
  const select = criar("select");
  select.setAttribute("aria-label", "Tipo da nota");
  select.append(...TIPOS.map((t) => criar("option", t)));
  select.value = tipo;

  const remover = criar("button", "Remover", "btn");
  remover.type = "button";
  remover.onclick = () => {
    bloco.remove();
    alterado = true;
  };

  const input = criar("input");
  input.setAttribute("aria-label", "Chave da nota fiscal");
  input.placeholder = "Cole a chave (44 caracteres)";
  input.value = chave;

  const aviso = criar("small");
  const conferir = () => {
    input.value = input.value.toUpperCase().replace(/[^0-9A-Z]/g, "");
    const v = input.value;
    aviso.className = v && !chaveValida(v) ? "erro" : "";
    if (!v) aviso.textContent = "";
    else if (chaveValida(v))
      aviso.textContent = `Chave válida. NF nº ${Number(v.slice(25, 34))}`;
    else
      aviso.textContent = `Confira a chave: ${v.length} de 44 caracteres ou dígito incorreto.`;
  };
  input.oninput = conferir;
  conferir();

  bloco.append(select, remover, input, aviso);
  $("chaves").append(bloco);
}

// Preenche o nome a partir de um código já cadastrado
function completar(campoCodigo, campos) {
  form.elements[campoCodigo].addEventListener("change", (e) => {
    const codigo = e.target.value.trim();
    const antiga =
      codigo && [...garantias].reverse().find((g) => g[campoCodigo] === codigo);
    if (!antiga) return;
    campos.forEach((c) => {
      if (!form.elements[c].value) form.elements[c].value = antiga[c] || "";
    });
  });
}

form.addEventListener("input", () => {
  alterado = true;
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const registro = { id: editando || Date.now().toString(36) };
  CAMPOS.forEach((c) => {
    registro[c] = form.elements[c].value.trim();
  });
  registro.chaves = [...document.querySelectorAll(".chave")]
    .map((b) => ({
      tipo: b.querySelector("select").value,
      chave: b.querySelector("input").value,
    }))
    .filter((c) => c.chave);

  if (
    registro.chaves.some((c) => !chaveValida(c.chave)) &&
    !(await avisar({
      titulo: "Há uma chave com erro",
      texto: "Confira o número da nota. Deseja salvar mesmo assim?",
      acao: "Salvar assim",
      cancelar: true,
    }))
  )
    return;

  const lista = editando
    ? garantias.map((g) => (g.id === editando ? registro : g))
    : [registro, ...garantias];
  if (!gravar(lista)) return;
  const eraEdicao = Boolean(editando);
  alterado = false;
  fechar();
  if (eraEdicao) verDetalhes(registro);
});

$("excluir").onclick = async () => {
  const atual = garantias.find((g) => g.id === editando);
  const confirmou = await avisar({
    titulo: "Excluir garantia?",
    texto: `O pedido ${atual.pedido}, de ${atual.cliente}, será apagado. Não dá para desfazer.`,
    acao: "Excluir",
    cancelar: true,
    perigo: true,
  });
  if (!confirmou) return;
  if (gravar(garantias.filter((g) => g.id !== editando))) fechar();
};

// ---------- tela de detalhes (somente leitura) ----------
let detalheAtual = null;

async function verDetalhes(g) {
  if (!(await podeDescartar())) return;
  fechar();
  detalheAtual = g;
  $("detTitulo").textContent = `Pedido ${g.pedido}`;
  $("detSub").textContent = g.cliente;
  $("detStatus").textContent = STATUS[g.status];
  $("detStatus").className = `status ${g.status}`;

  const cartao = (titulo, itens) => {
    const bloco = criar("article");
    const lista = criar("dl");
    itens.forEach(([nome, valor]) =>
      lista.append(criar("dt", nome), criar("dd", valor || "—")),
    );
    bloco.append(criar("h3", titulo), lista);
    return bloco;
  };

  const notas = criar("article", undefined, "largo");
  notas.append(criar("h3", "Chaves de nota fiscal"));
  if (!g.chaves?.length) notas.append(criar("p", "Nenhuma chave cadastrada."));
  (g.chaves || []).forEach(({ tipo, chave }) => {
    const copiar = criar("button", "Copiar", "btn");
    copiar.onclick = () =>
      navigator.clipboard
        .writeText(chave)
        .then(() => {
          copiar.textContent = "Copiada";
        })
        .catch(() => {
          copiar.textContent = "Selecione e copie";
        });
    const item = criar("div", undefined, "det-chave");
    item.append(
      criar("strong", tipo),
      criar("span", chave.replace(/(.{4})/g, "$1 ").trim()),
      copiar,
    );
    notas.append(item);
  });

  $("detCorpo").replaceChildren(
    cartao("Cliente", [
      ["Nome", g.cliente],
      ["Código", g.codCliente],
    ]),
    cartao("Produto", [
      ["Nome", g.produto],
      ["Código interno", g.codProduto],
      ["Marca", g.marca],
      ["Nº de série", g.serie],
    ]),
    cartao("Garantia", [
      ["Data da venda", dataBR(g.venda)],
      ["Data do retorno", dataBR(g.retorno)],
      ["Motivo", g.motivo],
      ["Ordem", g.ordem],
      ...(diasParado(g) === null
        ? []
        : [["Parada há", textoDias(diasParado(g))]]),
    ]),
    notas,
    cartao("Observações", [["Anotações", g.obs]]),
  );

  document.querySelector(".layout").hidden = true;
  $("detalhes").hidden = false;
  window.scrollTo(0, 0);
  $("voltar").focus();
}

function voltar() {
  $("detalhes").hidden = true;
  document.querySelector(".layout").hidden = false;
}

$("voltar").onclick = voltar;
$("editar").onclick = () => {
  voltar();
  abrir(detalheAtual);
};

// ---------- backup e exportação ----------
function baixar(nome, conteudo, tipo) {
  const link = criar("a");
  link.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function mostrarBackup() {
  let data = null;
  try {
    data = localStorage.getItem(CHAVE_BACKUP);
  } catch (erro) {
    /* sem acesso ao armazenamento */
  }
  const dias = data ? (new Date(hoje()) - new Date(data)) / 86400000 : Infinity;
  $("ultimoBackup").textContent = data
    ? `Último backup: ${dataBR(data)}`
    : "Nenhum backup feito";
  $("ultimoBackup").classList.toggle(
    "atrasado",
    dias > 7 && garantias.length > 0,
  );
}

$("backup").onclick = () => {
  baixar(
    `garantias-backup-${hoje()}.json`,
    JSON.stringify(garantias, null, 2),
    "application/json",
  );
  try {
    localStorage.setItem(CHAVE_BACKUP, hoje());
  } catch (erro) {
    /* backup já foi baixado */
  }
  mostrarBackup();
};

$("restaurar").onchange = async (e) => {
  const arquivo = e.target.files[0];
  e.target.value = "";
  if (!arquivo) return;
  try {
    const lista = JSON.parse(await arquivo.text());
    if (
      !Array.isArray(lista) ||
      !lista.every((g) => g && g.id && "pedido" in g)
    )
      throw new Error();
    if (
      !(await avisar({
        titulo: "Restaurar backup?",
        texto: `As ${garantias.length} garantias atuais serão substituídas pelas ${lista.length} do backup.`,
        acao: "Restaurar",
        cancelar: true,
        perigo: true,
      }))
    )
      return;
    podeSalvar = true;
    if (gravar(lista)) {
      alterado = false;
      fechar();
      voltar();
      mostrarBackup();
    }
  } catch (erro) {
    avisar({
      titulo: "Arquivo inválido",
      texto: "Este arquivo não é um backup válido.",
    });
  }
};

$("restaurarBtn").onkeydown = (e) => {
  if (e.key === "Enter") $("restaurar").click();
};

$("exportar").onclick = () => {
  const celula = (v) => {
    let t = String(v ?? "");
    if (/^[=+\-@]/.test(t)) t = `'${t}`; // evita que o Excel execute como fórmula
    return `"${t.replace(/"/g, '""')}"`;
  };
  const titulos = [
    "Pedido/NF",
    "Cód. cliente",
    "Cliente",
    "Cód. produto",
    "Produto",
    "Marca",
    "Nº de série",
    "Venda",
    "Retorno",
    "Motivo",
    "Ordem",
    "Status",
    "Observações",
    "Chaves",
  ];
  const linhas = garantias.map((g) => [
    ...CAMPOS.map((c) =>
      c === "venda" || c === "retorno"
        ? dataBR(g[c])
        : c === "status"
          ? STATUS[g[c]]
          : g[c],
    ),
    (g.chaves || []).map((c) => `${c.tipo}: ${c.chave}`).join(" / "),
  ]);
  const csv = [titulos, ...linhas]
    .map((l) => l.map(celula).join(";"))
    .join("\r\n");
  baixar(`garantias-${hoje()}.csv`, "\uFEFF" + csv, "text/csv;charset=utf-8");
};

// ---------- início ----------
form.elements.status.append(
  ...Object.entries(STATUS).map(
    ([valor, nome]) =>
      new Option(nome, valor, valor === "analise", valor === "analise"),
  ),
);
completar("codCliente", ["cliente"]);
completar("codProduto", ["produto", "marca"]);
$("busca").oninput = desenhar;
$("nova").onclick = () => abrir(null);
$("fechar").onclick = async () => {
  if (await podeDescartar()) fechar();
};
$("addChave").onclick = () => {
  adicionarChave();
  alterado = true;
};
window.addEventListener("beforeunload", (e) => {
  if (alterado) e.preventDefault();
});
desenhar();
mostrarBackup();
