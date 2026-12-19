const CHAVE_DADOS = "garantias:v1";
const CHAVE_BACKUP = "garantias:ultimoBackup";
const STATUS = {
  analise: "Em análise",
  enviar: "Enviar para fábrica",
  aguardando: "Aguardando fabricante",
  trocado: "Trocado",
  recusado: "Recusado",
};
const PRAZO_DIAS = 15; // acima disso, a pendência aparece como atrasada
const CAMPOS = [
  "pedido",
  "nf",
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
let aba = "garantias"; // 'garantias' ou 'envios'
let mesSelecionado = ""; // AAAA-MM, 'todos' ou 'pendentes'
let mesEnvios = ""; // AAAA-MM, 'todos' ou 'aguardando'
let filtroEnvios = "todas";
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
const pendente = (g) =>
  g.status === "analise" || g.status === "enviar" || g.status === "aguardando";
const diasDesde = (data) =>
  Math.max(0, Math.round((new Date(hoje()) - new Date(data)) / 86400000));
function diasParado(g) {
  return pendente(g) && g.retorno ? diasDesde(g.retorno) : null;
}
const textoDias = (d) => (d === 1 ? "1 dia" : `${d} dias`);
// "Enviar para fábrica" primeiro, depois as pendentes mais antigas, depois as resolvidas
const prioridade = (g) =>
  pendente(g)
    ? (diasParado(g) ?? -1) + (g.status === "enviar" ? 100000 : 0)
    : -2;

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
const opc = (valor, texto) => {
  const o = criar("option", texto);
  o.value = valor;
  return o;
};

function rotuloMes(m) {
  const [a, n] = m.split("-");
  const texto = new Date(Number(a), Number(n) - 1, 1).toLocaleDateString(
    "pt-BR",
    { month: "long", year: "numeric" },
  );
  return texto[0].toUpperCase() + texto.slice(1);
}

// Mês da garantia: pela data de retorno; se não houver, pelo dia em que foi cadastrada
function dataDoId(id) {
  const t = parseInt(id, 36);
  return t > 1.5e12 && t < 4e12 ? new Date(t).toLocaleDateString("en-CA") : "";
}
const mesDe = (g) => (g.retorno || dataDoId(g.id) || hoje()).slice(0, 7);

// Fluxo da fábrica: "Enviar para fábrica" -> "Aguardando fabricante" -> "Trocado" ou "Recusado".
// Depois de passar por ele, a garantia fica na aba de envios (g.fabrica) e não volta para a lista do mês.
const foiEnviado = (g) =>
  g.status === "aguardando" ||
  ((g.status === "trocado" || g.status === "recusado") && g.fabrica === true);
const daFabrica = (g) => g.status === "enviar" || foiEnviado(g);
const mesEnvio = (g) =>
  (g.enviadoEm || g.retorno || dataDoId(g.id) || hoje()).slice(0, 7);

const td = (texto, detalhe) => {
  const el = criar("td", texto || "—");
  if (detalhe) el.append(criar("small", detalhe));
  return el;
};

function tdPedido(g) {
  const el = criar("td");
  el.append(criar("button", g.pedido, "pedido")); // botão: dá para abrir pelo teclado
  if (g.nf) el.append(criar("small", `NF ${g.nf}`));
  return el;
}

function tdStatus(g) {
  const el = criar("td");
  el.append(criar("span", STATUS[g.status], `status ${g.status}`));
  const dias = diasParado(g);
  if (dias > PRAZO_DIAS) {
    const aviso = criar("small");
    aviso.append(
      criar("span", `Atrasada: ${textoDias(dias)}`, "status recusado"),
    );
    el.append(aviso);
  } else if (dias !== null) {
    el.append(criar("small", `há ${textoDias(dias)}`));
  } else if (pendente(g)) {
    el.append(criar("small", "sem data de retorno"));
  }
  return el;
}

function desenhar() {
  const nEnvios = garantias.filter((g) => g.status === "enviar").length;
  $("contaEnvios").textContent = nEnvios || "";
  $("contaEnvios").classList.toggle("alerta", nEnvios > 0);
  $("abaGarantias").classList.toggle("ativa", aba === "garantias");
  $("abaEnvios").classList.toggle("ativa", aba === "envios");
  $("visaoGarantias").hidden = aba !== "garantias";
  $("visaoEnvios").hidden = aba !== "envios";
  if (aba === "envios") desenharEnvios();
  else desenharGarantias();
}

function desenharGarantias() {
  const termo = normalizar($("busca").value).trim();
  const semEspacos = termo.replace(/\s/g, "");
  const casa = (g) => {
    const texto = normalizar(
      [
        ...CAMPOS.map((c) => g[c]),
        dataBR(g.venda),
        dataBR(g.retorno),
        ...(g.chaves || []).map((c) => c.chave),
      ].join(" | "),
    );
    return (
      texto.includes(termo) ||
      (/^\d{12,}$/.test(semEspacos) && texto.includes(semEspacos))
    );
  };
  const abertas = (g) => g.status === "analise";

  // Mês: a lista mostra um mês por vez. A pesquisa procura em todos os meses.
  const meses = [...new Set([hoje().slice(0, 7), ...garantias.map(mesDe)])]
    .sort()
    .reverse();
  if (
    !meses.includes(mesSelecionado) &&
    mesSelecionado !== "todos" &&
    mesSelecionado !== "pendentes"
  )
    mesSelecionado = hoje().slice(0, 7);
  $("mes").replaceChildren(
    ...meses.map((m) => opc(m, rotuloMes(m))),
    opc("todos", "Todos os meses"),
    opc("pendentes", "Pendentes de todos os meses"),
  );
  $("mes").value = mesSelecionado;
  $("mes").disabled = Boolean(termo);

  let lista;
  if (termo) lista = garantias.filter(casa);
  else if (mesSelecionado === "pendentes") lista = garantias.filter(abertas);
  else if (mesSelecionado === "todos")
    lista = garantias.filter((g) => !daFabrica(g));
  else
    lista = garantias.filter(
      (g) => !daFabrica(g) && mesDe(g) === mesSelecionado,
    );

  const aviso = $("avisoMeses");
  const outros = garantias.filter(
    (g) => abertas(g) && mesDe(g) !== mesSelecionado,
  ).length;
  aviso.replaceChildren();
  if (termo) aviso.append("Pesquisando em todos os meses e abas.");
  else if (mesSelecionado === "pendentes")
    aviso.append("Mostrando as pendentes de todos os meses.");
  else if (mesSelecionado !== "todos" && outros) {
    const ver = criar("button", "Ver pendentes", "link");
    ver.onclick = () => {
      mesSelecionado = "pendentes";
      desenhar();
    };
    aviso.append(`Há ${outros} garantia(s) pendente(s) em outros meses. `, ver);
  }
  aviso.hidden = !aviso.childNodes.length;

  const opcoes = Object.entries(STATUS).filter(
    ([valor]) => termo || ["analise", "trocado", "recusado"].includes(valor),
  );
  const botoes = [["todas", "Todas"], ...opcoes].map(([valor, nome]) => {
    const total = lista.filter(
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
  });
  $("filtros").replaceChildren(...botoes);

  const visiveis = lista
    .filter((g) => filtro === "todas" || g.status === filtro)
    .sort((a, b) => prioridade(b) - prioridade(a));
  $("linhas").replaceChildren(...visiveis.map(linha));
  $("vazio").hidden = visiveis.length > 0;
  $("vazio").textContent = !garantias.length
    ? "Nenhuma garantia ainda. Clique em “Nova garantia” para cadastrar."
    : termo || filtro !== "todas"
      ? "Nenhuma garantia encontrada. Confira a busca ou o filtro."
      : "Nenhuma garantia neste período.";
}

function linha(g) {
  const tr = criar(
    "tr",
    undefined,
    [g.id === editando && "selecionada", g.status === "enviar" && "urgente"]
      .filter(Boolean)
      .join(" "),
  );
  tr.append(
    tdPedido(g),
    td(g.cliente, g.codCliente && `Cód. ${g.codCliente}`),
    td(
      g.produto,
      [g.codProduto && `Cód. ${g.codProduto}`, g.marca]
        .filter(Boolean)
        .join(", "),
    ),
    td(dataBR(g.venda), dataBR(g.retorno)),
    td(g.motivo),
    td(g.ordem),
    tdStatus(g),
  );
  tr.onclick = () => verDetalhes(g);
  return tr;
}

// ---------- aba de envios para a fábrica ----------
function desenharEnvios() {
  // 1) Para enviar agora: tudo que está com "Enviar para fábrica", em um bloco por marca
  const paraEnviar = garantias
    .filter((g) => g.status === "enviar")
    .sort((a, b) => (a.retorno || "").localeCompare(b.retorno || ""));
  const grupos = new Map();
  paraEnviar.forEach((g) => {
    const nome = (g.marca || "").trim() || "Sem marca";
    if (!grupos.has(normalizar(nome)))
      grupos.set(normalizar(nome), {
        nome: nome[0].toUpperCase() + nome.slice(1),
        itens: [],
      });
    grupos.get(normalizar(nome)).itens.push(g);
  });
  const linhas = [...grupos.values()]
    .sort((a, b) => a.nome.localeCompare(b.nome))
    .flatMap((grupo) => {
      const cabecalho = criar("tr", undefined, "grupo");
      const celula = criar("td", `${grupo.nome} · ${grupo.itens.length}`);
      celula.colSpan = 7;
      cabecalho.append(celula);
      return [cabecalho, ...grupo.itens.map(linhaEnvio)];
    });
  $("linhasEnvios").replaceChildren(...linhas);
  $("vazioEnvios").hidden = paraEnviar.length > 0;

  // 2) Enviados: ficam aqui, separados por mês de envio, até a fábrica trocar ou recusar
  const enviados = garantias.filter(foiEnviado);
  const meses = [...new Set([hoje().slice(0, 7), ...enviados.map(mesEnvio)])]
    .sort()
    .reverse();
  if (
    !meses.includes(mesEnvios) &&
    mesEnvios !== "todos" &&
    mesEnvios !== "aguardando"
  )
    mesEnvios = hoje().slice(0, 7);
  $("mesEnvios").replaceChildren(
    ...meses.map((m) => opc(m, rotuloMes(m))),
    opc("todos", "Todos os meses"),
    opc("aguardando", "Aguardando fabricante (todos os meses)"),
  );
  $("mesEnvios").value = mesEnvios;

  let lista;
  if (mesEnvios === "todos") lista = enviados;
  else if (mesEnvios === "aguardando")
    lista = enviados.filter((g) => g.status === "aguardando");
  else lista = enviados.filter((g) => mesEnvio(g) === mesEnvios);

  const aviso = $("avisoEnvios");
  const outros = enviados.filter(
    (g) => g.status === "aguardando" && mesEnvio(g) !== mesEnvios,
  ).length;
  aviso.replaceChildren();
  if (mesEnvios === "aguardando")
    aviso.append("Mostrando os que aguardam a fábrica, de todos os meses.");
  else if (mesEnvios !== "todos" && outros) {
    const ver = criar("button", "Ver", "link");
    ver.onclick = () => {
      mesEnvios = "aguardando";
      desenhar();
    };
    aviso.append(`Há ${outros} aguardando a fábrica em outros meses. `, ver);
  }
  aviso.hidden = !aviso.childNodes.length;

  const botoes = [
    ["todas", "Todas"],
    ["aguardando", STATUS.aguardando],
    ["trocado", STATUS.trocado],
    ["recusado", STATUS.recusado],
  ].map(([valor, nome]) => {
    const total = lista.filter(
      (g) => valor === "todas" || g.status === valor,
    ).length;
    const botao = criar(
      "button",
      `${nome} ${total}`,
      filtroEnvios === valor ? "btn ativo" : "btn",
    );
    botao.onclick = () => {
      filtroEnvios = valor;
      desenhar();
    };
    return botao;
  });
  $("filtrosEnvios").replaceChildren(...botoes);

  const visiveis = lista
    .filter((g) => filtroEnvios === "todas" || g.status === filtroEnvios)
    .sort((a, b) => (b.enviadoEm || "").localeCompare(a.enviadoEm || ""));
  $("linhasEnviados").replaceChildren(...visiveis.map(linhaEnviado));
  $("vazioEnviados").hidden = visiveis.length > 0;
}

function linhaEnvio(g) {
  const dias = diasParado(g);
  const parado = criar("td");
  parado.append(
    criar(
      "span",
      dias === null ? "—" : textoDias(dias),
      dias > PRAZO_DIAS ? "status recusado" : undefined,
    ),
  );

  const enviado = criar("button", "Marcar como enviado", "btn");
  enviado.onclick = (e) => {
    e.stopPropagation(); // não abre os detalhes
    const lista = garantias.map((x) =>
      x.id === g.id
        ? { ...x, status: "aguardando", fabrica: true, enviadoEm: hoje() }
        : x,
    );
    if (gravar(lista)) desenhar();
  };
  const acao = criar("td");
  acao.append(enviado);

  const tr = criar("tr", undefined, "urgente");
  tr.append(
    tdPedido(g),
    td(g.cliente, g.codCliente && `Cód. ${g.codCliente}`),
    td(
      g.produto,
      [g.codProduto && `Cód. ${g.codProduto}`, g.serie && `Série ${g.serie}`]
        .filter(Boolean)
        .join(", "),
    ),
    td(dataBR(g.retorno)),
    td(g.motivo),
    parado,
    acao,
  );
  tr.onclick = () => verDetalhes(g);
  return tr;
}

function linhaEnviado(g) {
  const situacao = criar("select", undefined, g.status); // a classe dá a cor do status
  situacao.setAttribute("aria-label", "Situação na fábrica");
  ["aguardando", "trocado", "recusado"].forEach((s) =>
    situacao.append(opc(s, STATUS[s])),
  );
  situacao.value = g.status;
  situacao.onclick = (e) => e.stopPropagation(); // não abre os detalhes
  situacao.onchange = () => {
    const lista = garantias.map((x) =>
      x.id === g.id ? { ...x, status: situacao.value, fabrica: true } : x,
    );
    if (gravar(lista)) desenhar();
  };
  const celulaSituacao = criar("td");
  celulaSituacao.append(situacao);

  const espera =
    g.status === "aguardando" && g.enviadoEm
      ? `há ${textoDias(diasDesde(g.enviadoEm))}`
      : "";
  const tr = criar("tr");
  tr.append(
    tdPedido(g),
    td(g.cliente, g.codCliente && `Cód. ${g.codCliente}`),
    td(
      g.produto,
      [g.codProduto && `Cód. ${g.codProduto}`, g.marca]
        .filter(Boolean)
        .join(", "),
    ),
    td(dataBR(g.enviadoEm), espera),
    td(g.motivo),
    celulaSituacao,
  );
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

function adicionarChave({ chave = "" } = {}) {
  const bloco = criar("div", undefined, "chave");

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

  bloco.append(input, remover, aviso);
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
    .map((b) => ({ chave: b.querySelector("input").value }))
    .filter((c) => c.chave);

  // Controle do fluxo da fábrica (não aparece no formulário)
  const anterior = garantias.find((g) => g.id === editando);
  registro.fabrica =
    registro.status === "analise"
      ? false
      : Boolean(anterior?.fabrica) ||
        registro.status === "enviar" ||
        registro.status === "aguardando";
  registro.enviadoEm = anterior?.enviadoEm || "";
  if (registro.status === "aguardando" && !registro.enviadoEm)
    registro.enviadoEm = hoje();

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
  $("detSub").textContent = g.nf ? `${g.cliente} · NF ${g.nf}` : g.cliente;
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
  (g.chaves || []).forEach(({ chave }) => {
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
    item.append(criar("span", chave.replace(/(.{4})/g, "$1 ").trim()), copiar);
    notas.append(item);
  });

  $("detCorpo").replaceChildren(
    cartao("Cliente", [
      ["Nome", g.cliente],
      ["Código", g.codCliente],
      ["Pedido", g.pedido],
      ["Nº da nota fiscal", g.nf],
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
      ...(g.enviadoEm ? [["Enviado à fábrica em", dataBR(g.enviadoEm)]] : []),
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
    "Pedido",
    "Nº da NF",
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
    (g.chaves || []).map((c) => c.chave).join(" / "),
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
$("abaGarantias").onclick = () => {
  aba = "garantias";
  desenhar();
};
$("abaEnvios").onclick = () => {
  aba = "envios";
  desenhar();
};
$("mes").onchange = () => {
  mesSelecionado = $("mes").value;
  desenhar();
};
$("mesEnvios").onchange = () => {
  mesEnvios = $("mesEnvios").value;
  desenhar();
};
mesSelecionado = hoje().slice(0, 7);
mesEnvios = hoje().slice(0, 7);
desenhar();
mostrarBackup();
