// Relatório de trocas por marca. Usa as funções e dados do script.js (carregue depois dele).
(() => {
  const MESES = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];

  document.head.append(
    criar(
      "style",
      `
    .rel-caixa { width: min(640px, calc(100% - 32px)); padding: 24px; border: 0; border-radius: 14px; color: var(--texto); box-shadow: 0 20px 60px rgb(0 0 0 / .3); }
    .rel-caixa::backdrop { background: rgb(20 40 61 / .55); }
    .rel-filtros { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
    .rel-filtros label { flex: 1 1 140px; }
    .rel-linha { display: grid; grid-template-columns: 120px 1fr 48px; gap: 10px; align-items: center; padding: 6px 0; }
    .rel-linha strong { text-align: right; }
    .rel-barra { height: 14px; min-width: 2px; border-radius: 7px; background: var(--azul); }
    .rel-total { display: flex; justify-content: space-between; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--linha); font-weight: 700; }
    .rel-nota { margin: 12px 0 0; color: var(--suave); font-size: 13px; }
    .rel-rodape { display: flex; justify-content: flex-end; margin-top: 20px; }
  `,
    ),
  );

  const opcao = (valor, texto) => {
    const o = criar("option", texto);
    o.value = valor;
    return o;
  };
  const campo = (nome, controle) => {
    const rotulo = criar("label", nome);
    rotulo.append(controle);
    return rotulo;
  };

  const ano = criar("select");
  const mes = criar("select");
  const situacao = criar("select");
  situacao.append(
    opcao("trocado", "Só trocados"),
    opcao("todas", "Todas as garantias"),
  );
  mes.append(
    opcao("", "Ano inteiro"),
    ...MESES.map((m, i) => opcao(String(i + 1).padStart(2, "0"), m)),
  );

  const resultado = criar("div");
  const fecharBotao = criar("button", "Fechar", "btn primario");
  const rodape = criar("div", undefined, "rel-rodape");
  rodape.append(fecharBotao);
  const filtros = criar("div", undefined, "rel-filtros");
  filtros.append(
    campo("Ano", ano),
    campo("Mês", mes),
    campo("Contar", situacao),
  );

  const caixa = criar("dialog", undefined, "rel-caixa");
  caixa.append(criar("h2", "Garantias por marca"), filtros, resultado, rodape);
  document.body.append(caixa);
  fecharBotao.onclick = () => caixa.close();

  function calcular() {
    const contadas = garantias.filter(
      (g) => situacao.value === "todas" || g.status === "trocado",
    );
    const prefixo = mes.value ? `${ano.value}-${mes.value}` : ano.value;
    const periodo =
      ano.value === "todos"
        ? contadas
        : contadas.filter((g) => (g.retorno || "").startsWith(prefixo));
    const semData =
      ano.value === "todos" ? 0 : contadas.filter((g) => !g.retorno).length;

    const grupos = new Map();
    periodo.forEach((g) => {
      const nome = (g.marca || "").trim() || "Sem marca";
      const item = grupos.get(normalizar(nome)) || {
        nome: nome[0].toUpperCase() + nome.slice(1),
        total: 0,
      };
      item.total += 1;
      grupos.set(normalizar(nome), item);
    });
    const marcas = [...grupos.values()].sort(
      (a, b) => b.total - a.total || a.nome.localeCompare(b.nome),
    );

    const linhas = marcas.map((m) => {
      const barra = criar("div", undefined, "rel-barra");
      barra.style.width = `${(m.total / marcas[0].total) * 100}%`;
      const linha = criar("div", undefined, "rel-linha");
      linha.append(
        criar("span", m.nome),
        barra,
        criar("strong", String(m.total)),
      );
      return linha;
    });
    if (!marcas.length)
      linhas.push(criar("p", "Nenhuma garantia neste período.", "rel-nota"));

    const total = criar("div", undefined, "rel-total");
    total.append(criar("span", "Total"), criar("span", String(periodo.length)));

    const avisos = [];
    if (grupos.has("sem marca"))
      avisos.push(
        "Algumas garantias estão sem marca. Edite-as para contarem na marca certa.",
      );
    if (semData)
      avisos.push(
        `${semData} garantia(s) sem data de retorno não entraram na contagem do período.`,
      );
    resultado.replaceChildren(
      ...linhas,
      total,
      ...avisos.map((t) => criar("p", t, "rel-nota")),
    );
  }

  function abrirRelatorio() {
    const anos = [
      ...new Set(
        garantias.map((g) => (g.retorno || "").slice(0, 4)).filter(Boolean),
      ),
    ]
      .sort()
      .reverse();
    if (!anos.length) anos.push(String(new Date().getFullYear()));
    const anterior = ano.value;
    ano.replaceChildren(
      ...anos.map((a) => opcao(a, a)),
      opcao("todos", "Todos os anos"),
    );
    ano.value =
      anos.includes(anterior) || anterior === "todos" ? anterior : anos[0];
    mes.disabled = ano.value === "todos";
    calcular();
    caixa.showModal();
  }

  [ano, mes, situacao].forEach((c) => {
    c.onchange = () => {
      mes.disabled = ano.value === "todos";
      calcular();
    };
  });

  const botao = criar("button", "Relatório", "btn");
  botao.onclick = abrirRelatorio;
  $("restaurarBtn").before(botao);
})();
