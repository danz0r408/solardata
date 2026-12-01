/* Explorar: a ficha única de um município ou estado (a mesma que o Início, os Rankings e as cidades semelhantes abrem)
   e, para descobrir, busca, recentes, sugestões e mapa. Com uma ficha aberta, ela vem primeiro e o mapa fica recolhido.
   A URL acompanha a ficha (indicadores.html?m=<IBGE> ou ?uf=<sigla>): recarregar ou compartilhar abre a mesma ficha. */
(function () {
  "use strict";
  if (!SD.sessao.exige()) return;

  var fmt = SD.fmt, el = SD.el, texto = SD.fmt.texto;
  var controle = null;
  // Média das 5.549 sedes municipais com dado no INPE (silver.inpe_solar_consolidado_2017)
  var IRRADIACAO_MEDIA_BRASIL = 5.04;
  var reduzMovimento = matchMedia("(prefers-reduced-motion: reduce)");
  var descobrir = el("descobrir");
  var aberto = null;      // {tipo, codigo, nome, uf} da ficha aberta (null = nenhuma)

  function renderRecentes() { SD.preencheRecentes(el("recentes"), function (l) { abreFicha(l, "recentes"); }, aberto || {}); }

  function rolaParaFicha() {
    var ficha = el("ficha");
    ficha.focus({ preventScroll: true });
    ficha.scrollIntoView({ behavior: reduzMovimento.matches ? "auto" : "smooth", block: "start" });
  }

  // Com ficha: a ficha vem primeiro e o "Descobrir no mapa" fica abaixo. Sem ficha: busca, recentes e mapa, abertos.
  function modoFicha(ativo) {
    el("ficha").hidden = !ativo;
    descobrir.classList.toggle("descobrir--livre", !ativo);
    if (!ativo) descobrir.open = true;
  }

  // Abre a ficha de um município ou estado. Vindo do mapa, o mapa continua aberto (a pessoa está navegando nele);
  // vindo da busca ou dos recentes, ele recolhe e a ficha fica no topo.
  function abreFicha(l, origem) {
    if (origem !== "mapa") descobrir.open = false;
    // abrir de novo a ficha que já está aberta não empilha outra entrada no Voltar
    if (aberto && SD.local.mesmo(aberto, l)) history.replaceState(null, "", SD.explorar.link(l));
    else history.pushState(null, "", SD.explorar.link(l));
    carrega(l, true);
  }

  function fechaFicha(empilhar) {
    if (controle) controle.abort();
    aberto = null;
    SD.explorar.fecha();
    fechaSemelhantes();
    modoFicha(false);
    if (empilhar) history.pushState(null, "", "indicadores.html");
    document.title = "Explorar · SolarData";
    renderRecentes();
    marcaNoMapa();
  }

  el("ficha-fechar").addEventListener("click", function () {
    fechaFicha(true);
    el("busca").focus();
  });

  SD.ligaBusca(el("busca"), el("resultados"), function (l) { abreFicha(l, "busca"); });

  // sugestões só são buscadas quando o usuário abre a seção
  document.querySelector(".suggest").addEventListener("toggle", function (ev) {
    if (ev.target.open) SD.preencheSugestoes(el("sugestoes"), function (l) { abreFicha(l, "recentes"); });
  });

  // o mapa recolhido não tem tamanho: ao abrir, refaz o enquadramento do estado ou da região
  descobrir.addEventListener("toggle", function () {
    if (!descobrir.open || !MAPA) return;
    vbAtual = null;
    enquadra(dentro ? [dentro] : regiao ? Object.keys(estados).filter(function (s) { return estados[s].regiao === regiao; }) : null);
  });

  // ---------- Mapa ----------

  var MAPA = window.SD_MAPA;
  var NS = "http://www.w3.org/2000/svg";
  // Estados: mesmo critério do ranking de estados (kW de potencial a instalar por mil domicílios).
  // Dentro de um estado, os municípios seguem pela nota de oportunidade.
  // valor: leitura completa (texto do mapa, aria-label); lista: coluna das listas; escala: pontas da legenda.
  var METRICAS = {
    potencial: {
      titulo: "Mais potencial por domicílio", classe: "map--oportunidade", campoUF: "kw_por_mil_domicilios", campoMun: "ipne",
      valor: function (v) { return fmt.numero(v, 1) + " kW de potencial por mil domicílios"; },
      lista: function (v) { return fmt.numero(v, 1) + " kW por mil domicílios"; },
      escala: function (v) { return fmt.numero(v, 1); },
      valorMun: function (v) { return "Nota " + fmt.numero(v, 0); },
      legenda: "kW de potencial por mil domicílios, o mesmo critério do ranking de estados. O Distrito Federal fica sem dado.",
      legendaMun: "Nota de oportunidade de cada município (0 a 100). Cor mais forte, menos explorada."
    },
    adocao: {
      titulo: "Onde já se vende mais", classe: "map--adocao", campoUF: "inst_por_mil_hab", campoMun: "inst_por_mil_hab",
      valor: function (v) { return fmt.numero(v, 1) + " instalações por mil habitantes"; },
      lista: function (v) { return fmt.numero(v, 1) + " por mil hab."; },
      escala: function (v) { return fmt.numero(v, 1) + " por mil hab."; },
      valorMun: function (v) { return fmt.numero(v, 1) + " por mil hab."; },
      legenda: "Onde já se vende mais: instalações por 1.000 habitantes (ANEEL). Não é oportunidade.",
      legendaMun: "Onde já se vende mais: instalações por 1.000 habitantes, em escala logarítmica. Não é oportunidade."
    }
  };
  var estados = {};       // sigla -> {codigo, nome, regiao, kw_por_mil_domicilios, inst_por_mil_hab}
  var formas = {};        // sigla -> <path> do estado
  var metrica = "potencial", regiao = "", regiaoNome = "Brasil";
  var dentro = null;      // sigla do estado aberto no mapa (null = Brasil)
  var camadaMun = null;   // <g> com os municípios do estado aberto
  var formasMun = {};     // código IBGE -> <path> do município
  var dadosMun = {};      // código IBGE -> {codigo, nome, populacao, instalacoes, inst_por_mil_hab, ipne}
  var cacheUF = {};       // sigla -> Promise<{paths, dados}>
  var pendente = null;    // estado a abrir assim que a lista de estados chegar

  function desenhaMapa() {
    var svg = el("mapa");
    svg.setAttribute("viewBox", "0 0 " + MAPA.largura + " " + MAPA.altura);
    var frag = document.createDocumentFragment();
    Object.keys(MAPA.ufs).forEach(function (sigla) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("d", MAPA.ufs[sigla]);
      p.setAttribute("class", "map__uf");
      p.setAttribute("role", "button");
      p.dataset.uf = sigla;
      formas[sigla] = p;
      frag.appendChild(p);
    });
    svg.appendChild(frag);
    // municípios ficam numa camada própria, por cima dos estados (o teclado usa a lista abaixo do mapa)
    camadaMun = document.createElementNS(NS, "g");
    camadaMun.setAttribute("class", "map__muns");
    camadaMun.setAttribute("aria-hidden", "true");
    svg.appendChild(camadaMun);

    function alvo(ev) {
      var p = ev.target.closest ? ev.target.closest(".map__uf, .map__mun") : null;
      if (!p) return null;
      if (p.dataset.mun) return dadosMun[p.dataset.mun] ? p : null;
      return estados[p.dataset.uf] && !p.classList.contains("map__uf--fora") && !dentro ? p : null;
    }
    function abre(p) {
      if (p.dataset.mun) {
        var m = dadosMun[p.dataset.mun];
        abreFicha({ tipo: "municipio", codigo: m.codigo, nome: m.nome, uf: dentro }, "mapa");
      } else {
        // tocar num estado só navega no mapa: a ficha do estado abre pela busca ou pelos rankings
        entraNoEstado(p.dataset.uf);
      }
    }
    svg.addEventListener("click", function (ev) { var p = alvo(ev); if (p) abre(p); });
    svg.addEventListener("keydown", function (ev) {
      var p = alvo(ev);
      if (p && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); abre(p); }
    });
    // passar o mouse ou focar mostra o valor sem precisar abrir
    function mostra(ev) {
      var p = alvo(ev);
      if (p) leitura(p.dataset.mun ? dadosMun[p.dataset.mun] : estados[p.dataset.uf], !!p.dataset.mun);
    }
    svg.addEventListener("pointerover", mostra);
    svg.addEventListener("focusin", mostra);
    svg.addEventListener("pointerleave", function () { leitura(null); });
  }

  function leitura(item, ehMun) {
    var m = METRICAS[metrica];
    if (!item) {
      el("mapa-leitura").textContent = dentro ? "Toque num município para abrir a ficha." : "Toque num estado para ver os municípios.";
      return;
    }
    var v = item[ehMun ? m.campoMun : m.campoUF];
    el("mapa-leitura").textContent = item.nome + ": " + (v == null ? "sem dado" : ehMun ? m.valorMun(v) : m.valor(v));
  }

  function atualizaMapa() { if (dentro) pintaMunicipios(); else pintaMapa(); leitura(null); }

  function pintaMapa() {
    var m = METRICAS[metrica], campo = m.campoUF;
    var valores = Object.keys(estados).map(function (s) { return estados[s][campo]; })
      .filter(function (v) { return v != null; });
    if (!valores.length) return;
    // escala sobre o Brasil todo: trocar de região não muda a cor de um estado
    var min = Math.min.apply(null, valores), max = Math.max.apply(null, valores), faixa = max - min || 1;
    el("mapa").setAttribute("class", "map__svg " + m.classe);

    Object.keys(formas).forEach(function (sigla) {
      var p = formas[sigla], u = estados[sigla];
      var v = u ? u[campo] : null;
      var naRegiao = !regiao || (u && u.regiao === regiao);
      p.classList.remove("map__uf--aberto");
      p.classList.toggle("map__uf--fora", !naRegiao);
      p.classList.toggle("map__uf--sem", v == null);
      p.style.setProperty("--t", v == null ? "0" : ((v - min) / faixa).toFixed(3));
      p.setAttribute("tabindex", naRegiao && u ? "0" : "-1");
      p.setAttribute("aria-hidden", naRegiao ? "false" : "true");
      p.setAttribute("aria-label", u ? u.nome + ", " + (v == null ? "sem dado" : m.valor(v)) : sigla);
    });

    el("mapa-min").textContent = m.escala(min);
    el("mapa-max").textContent = m.escala(max);
    el("mapa-legenda-texto").textContent = m.legenda;

    // os 3 maiores da região escolhida: a leitura do mapa em texto (e o alvo fácil para estados pequenos)
    var top = Object.keys(estados).map(function (s) { return estados[s]; })
      .filter(function (u) { return u[campo] != null && (!regiao || u.regiao === regiao); })
      .sort(function (a, b) { return b[campo] - a[campo]; }).slice(0, 3);
    var lista = el("mapa-top");
    lista.innerHTML = "";
    top.forEach(function (u, i) {
      lista.appendChild(itemLista(i + 1, u.nome, m.lista(u[campo]), function () { entraNoEstado(u.codigo); }));
    });
    el("mapa-top-titulo").textContent = m.titulo + " · " + regiaoNome;

    enquadra(regiao ? Object.keys(estados).filter(function (s) { return estados[s].regiao === regiao; }) : null);
    marcaNoMapa();
  }

  function itemLista(pos, nome, valor, aoClicar) {
    var li = document.createElement("li");
    var b = document.createElement("button");
    b.type = "button";
    b.innerHTML = '<span class="rank__pos">' + pos + '</span><span class="results__name">' + SD.escapa(nome) +
      '</span><span class="map__top-valor">' + SD.escapa(valor) + "</span>";
    b.addEventListener("click", aoClicar);
    li.appendChild(b);
    return li;
  }

  // ---------- Dentro de um estado: municípios ----------

  function carregaUF(sigla) {
    if (!cacheUF[sigla]) {
      cacheUF[sigla] = Promise.all([
        fetch("mapas/municipios/" + encodeURIComponent(sigla) + ".json").then(function (r) {
          if (!r.ok) throw new Error("Contornos dos municípios indisponíveis.");
          return r.json();
        }),
        SD.api("/ufs/" + encodeURIComponent(sigla) + "/municipios")
      ]).then(function (res) { return { paths: res[0], dados: res[1] }; });
      cacheUF[sigla].catch(function () { delete cacheUF[sigla]; });  // permite tentar de novo
    }
    return cacheUF[sigla];
  }

  function entraNoEstado(sigla) {
    if (!estados[sigla]) { pendente = sigla; return; }   // a lista de estados ainda não chegou
    if (dentro === sigla) { marcaNoMapa(); return; }
    dentro = sigla;
    var u = estados[sigla];
    el("mapa-titulo").textContent = u.nome;
    el("mapa-voltar").hidden = false;
    el("regioes").hidden = true;
    el("mapa-estados").hidden = true;
    el("mapa-municipios").hidden = false;
    el("mun-titulo").textContent = "Municípios de " + u.nome;
    el("mun-total").textContent = "";
    el("mun-filtro").value = "";
    el("mun-lista").innerHTML = '<li class="results__empty">Carregando municípios…</li>';
    el("mun-mais").hidden = true;
    el("mun-menos").hidden = true;

    // vizinhos ficam apagados como contexto; o estado aberto vira só o contorno, por cima dos municípios
    Object.keys(formas).forEach(function (s) {
      var p = formas[s];
      p.classList.toggle("map__uf--fora", s !== sigla);
      p.classList.toggle("map__uf--aberto", s === sigla);
      p.setAttribute("tabindex", "-1");
      p.setAttribute("aria-hidden", "true");
    });
    camadaMun.innerHTML = "";
    formasMun = {};
    dadosMun = {};
    enquadra([sigla]);
    leitura(null);

    carregaUF(sigla).then(function (r) {
      if (dentro !== sigla) return;   // o usuário já saiu ou trocou de estado
      r.dados.forEach(function (m) { dadosMun[m.codigo] = m; });
      var frag = document.createDocumentFragment();
      Object.keys(r.paths).forEach(function (cod) {
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", r.paths[cod]);
        p.setAttribute("class", "map__mun");
        p.dataset.mun = cod;
        formasMun[cod] = p;
        frag.appendChild(p);
      });
      camadaMun.appendChild(frag);
      // contorno do estado por cima dos municípios
      el("mapa").appendChild(formas[sigla]);
      pintaMunicipios();
    }).catch(function (e) {
      if (dentro !== sigla) return;
      el("mun-lista").innerHTML = '<li class="results__empty">' + SD.escapa(e.message) + "</li>";
    });
  }

  function saiDoEstado() {
    dentro = null;
    camadaMun.innerHTML = "";
    formasMun = {};
    dadosMun = {};
    el("mapa-titulo").textContent = "Estados";
    el("mapa-voltar").hidden = true;
    el("regioes").hidden = false;
    el("mapa-estados").hidden = false;
    el("mapa-municipios").hidden = true;
    pintaMapa();
    leitura(null);
  }
  el("mapa-voltar").addEventListener("click", saiDoEstado);

  function pintaMunicipios() {
    var m = METRICAS[metrica], campo = m.campoMun;
    var lista = Object.keys(dadosMun).map(function (c) { return dadosMun[c]; });
    var escala;
    if (metrica === "potencial") {
      // a nota já vai de 0 a 100
      escala = function (v) { return v / 100; };
      el("mapa-min").textContent = "0";
      el("mapa-max").textContent = "100";
    } else {
      // adoção é muito assimétrica: escala log para separar os municípios de adoção baixa
      var vals = lista.map(function (x) { return x[campo]; }).filter(function (v) { return v != null; });
      var lmin = Math.log1p(Math.min.apply(null, vals)), lmax = Math.log1p(Math.max.apply(null, vals));
      var faixa = lmax - lmin || 1;
      escala = function (v) { return (Math.log1p(v) - lmin) / faixa; };
      el("mapa-min").textContent = m.escala(Math.min.apply(null, vals));
      el("mapa-max").textContent = m.escala(Math.max.apply(null, vals));
    }
    el("mapa").setAttribute("class", "map__svg " + m.classe);
    Object.keys(formasMun).forEach(function (cod) {
      var p = formasMun[cod], d = dadosMun[cod];
      var v = d ? d[campo] : null;
      p.classList.toggle("map__mun--sem", v == null);
      p.style.setProperty("--t", v == null ? "0" : escala(v).toFixed(3));
    });
    el("mapa-legenda-texto").textContent = m.legendaMun;
    el("mun-total").textContent = fmt.numero(lista.length) + " municípios";
    marcaNoMapa();
    limiteMun = PASSO_MUN;
    renderListaMun();
  }

  // Lista ranqueada pela métrica do mapa, com filtro por nome
  var PASSO_MUN = 10, limiteMun = PASSO_MUN;

  function semAcento(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

  function renderListaMun() {
    var m = METRICAS[metrica], campo = m.campoMun;
    var termo = semAcento(el("mun-filtro").value.trim());
    var ordenados = Object.keys(dadosMun).map(function (c) { return dadosMun[c]; })
      .sort(function (a, b) {
        if (a[campo] == null) return 1;
        if (b[campo] == null) return -1;
        return b[campo] - a[campo] || b.populacao - a.populacao;
      });
    var lista = el("mun-lista");
    lista.innerHTML = "";
    var mostrados = 0, encontrados = 0, frag = document.createDocumentFragment();
    ordenados.forEach(function (x, i) {
      if (termo && semAcento(x.nome).indexOf(termo) < 0) return;
      encontrados++;
      if (mostrados >= limiteMun) return;
      mostrados++;
      // a posição é sempre a do ranking do estado, mesmo filtrando
      frag.appendChild(itemLista(i + 1, x.nome, x[campo] == null ? "sem dado" : m.valorMun(x[campo]), function () {
        abreFicha({ tipo: "municipio", codigo: x.codigo, nome: x.nome, uf: dentro }, "mapa");
      }));
    });
    if (!encontrados) lista.innerHTML = '<li class="results__empty">Nenhum município com esse nome.</li>';
    else lista.appendChild(frag);
    el("mun-mais").hidden = mostrados >= encontrados;
    el("mun-menos").hidden = limiteMun <= PASSO_MUN || mostrados <= PASSO_MUN;
  }

  var timerFiltro = null;
  el("mun-filtro").addEventListener("input", function () {
    clearTimeout(timerFiltro);
    timerFiltro = setTimeout(function () { limiteMun = PASSO_MUN; renderListaMun(); }, 120);
  });
  el("mun-mais").addEventListener("click", function () { limiteMun += 20; renderListaMun(); });
  el("mun-menos").addEventListener("click", function () {
    limiteMun = PASSO_MUN;
    renderListaMun();
    SD.trazParaTela(el("mun-titulo"));
  });

  // ---------- Enquadramento ----------
  // Zoom num conjunto de estados (região ou estado aberto); Brasil inteiro com null.
  // A moldura do mapa tem proporção fixa (a do Brasil): o recorte é ampliado para essa mesma proporção,
  // centrado no conjunto. Assim o mapa não muda de altura e a tela abaixo dele não pula.
  var vbAtual = null, animacao = null;

  function recorte(siglas) {
    var W = MAPA.largura, H = MAPA.altura;
    if (!siglas || !siglas.length) return [0, 0, W, H];
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    siglas.forEach(function (s) {
      if (!formas[s]) return;
      var b = formas[s].getBBox();
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height);
    });
    if (x0 === Infinity) return [0, 0, W, H];
    var w = (x1 - x0) * 1.12, h = (y1 - y0) * 1.12;   // 6% de margem de cada lado
    if (w / h > W / H) h = w * H / W; else w = h * W / H;
    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    return [cx - w / 2, cy - h / 2, w, h];
  }

  function aplicaViewBox(vb) {
    vbAtual = vb;
    el("mapa").setAttribute("viewBox", vb.map(function (n) { return n.toFixed(2); }).join(" "));
    // traço constante na tela, qualquer que seja o zoom
    el("mapa").style.setProperty("--zoom", (MAPA.largura / vb[2]).toFixed(3));
  }

  function enquadra(siglas) {
    var alvo = recorte(siglas);
    if (animacao) cancelAnimationFrame(animacao);
    var inicio = vbAtual;
    if (!inicio || reduzMovimento.matches) { aplicaViewBox(alvo); return; }
    var t0 = performance.now(), DURACAO = 320;
    function passo(agora) {
      var t = Math.min((agora - t0) / DURACAO, 1);
      var e = 1 - Math.pow(1 - t, 4);   // ease-out-quart
      aplicaViewBox(inicio.map(function (v, i) { return v + (alvo[i] - v) * e; }));
      animacao = t < 1 ? requestAnimationFrame(passo) : null;
    }
    animacao = requestAnimationFrame(passo);
  }

  // destaca o que está aberto: o estado (no Brasil) ou o município (dentro do estado)
  function marcaNoMapa() {
    var atual = aberto || {};
    var sigla = atual.tipo === "uf" ? atual.codigo : atual.uf;
    Object.keys(formas).forEach(function (s) {
      var p = formas[s];
      p.classList.toggle("map__uf--atual", !dentro && s === sigla);
      if (!dentro && s === sigla && p.parentNode) p.parentNode.insertBefore(p, camadaMun);  // contorno por cima dos vizinhos
    });
    Object.keys(formasMun).forEach(function (c) {
      var ativo = atual.tipo === "municipio" && String(atual.codigo) === c;
      formasMun[c].classList.toggle("map__mun--atual", ativo);
      if (ativo) camadaMun.appendChild(formasMun[c]);
    });
  }

  function ligaGrupo(seletor, aoTrocar) {
    var botoes = document.querySelectorAll(seletor + " button");
    botoes.forEach(function (b) {
      b.addEventListener("click", function () {
        botoes.forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
        aoTrocar(b);
      });
    });
  }
  ligaGrupo(".map .toggle", function (b) { metrica = b.dataset.mapa; atualizaMapa(); });
  // data-regiao segue o nome dos dados ("Centro Oeste"); o texto do botão é o nome exibido
  ligaGrupo("#regioes", function (b) { regiao = b.dataset.regiao; regiaoNome = b.textContent; pintaMapa(); leitura(null); });

  if (MAPA) {
    desenhaMapa();
    SD.api("/ufs").then(function (ufs) {
      ufs.forEach(function (u) { estados[u.codigo] = u; });
      pintaMapa();
      if (pendente) { var s = pendente; pendente = null; entraNoEstado(s); }
    }).catch(function () {
      el("mapa-leitura").textContent = "Não foi possível carregar o mapa agora. A busca acima continua funcionando.";
    });
  } else {
    document.querySelector(".map").hidden = true;
  }

  // ---------- Ficha ----------

  function preenche(dd, par, delta) {
    dd.innerHTML = "";
    if (par.prefixo) dd.insertAdjacentHTML("beforeend", '<span class="unit unit--pre">' + par.prefixo + "</span>");
    dd.appendChild(document.createTextNode(par.valor));
    if (par.unidade) dd.insertAdjacentHTML("beforeend", '<span class="unit">' + SD.escapa(par.unidade) + "</span>");
    if (delta) dd.insertAdjacentHTML("beforeend", '<span class="delta">' + SD.escapa(delta) + "</span>");
  }

  // 1) Cabeçalho: distância da base e "Tornar minha base"
  function renderCabecalho(r) {
    var base = SD.local.escolhido() ? SD.local.atual() : null;
    var ehBase = SD.local.mesmo(base, r);
    var dist = el("ficha-dist");
    dist.hidden = !ehBase && r.distancia_km == null;
    dist.textContent = ehBase ? "Sua base" : r.distancia_km != null ? "A " + fmt.numero(r.distancia_km) + " km da sua base" : "";
    el("ficha-base").hidden = ehBase;
  }

  el("ficha-base").addEventListener("click", function () {
    // enquanto a ficha carrega, o local ainda não tem nome: não grava uma base sem nome
    if (!aberto || !aberto.nome) return;
    SD.local.escolhe(aberto);
    el("ficha-dist").hidden = false;
    el("ficha-dist").textContent = "Sua base";
    el("ficha-base").hidden = true;
    // o botão some: o foco vai para o aviso de que esta é a base (lido pelo leitor de tela)
    el("ficha-dist").focus();
  });

  // 2) Resposta: nota, nível, manchete e barras na mesma escala (a maior ocupa a largura toda)
  function renderResposta(r) {
    var ipne = r.ipne;
    el("f-nota").hidden = !ipne;
    el("f-oport-aviso").hidden = !!ipne;
    if (!ipne) {
      el("f-oport-aviso").innerHTML = SD.textos.semNota(r);
      return;
    }
    el("ipne-valor").textContent = ipne.score;
    el("ipne-nivel").textContent = ipne.nivel;
    el("ipne-manchete").textContent = ipne.manchete;

    var hoje = r.instalacoes, ref = ipne.referencia;
    var max = Math.max(hoje, ref) || 1;
    var barra = function (id, valor, rotulo) {
      var b = el(id);
      b.style.width = Math.max(valor / max * 100, valor > 0 ? 1.5 : 0) + "%";
      b.title = rotulo + ": " + fmt.numero(valor) + " instalações";
      el(id + "-v").textContent = texto(fmt.compacto(valor));
    };
    barra("cmp-hoje", hoje, "Hoje");
    barra("cmp-ref", ref, "Cidades parecidas");
    el("ipne-compare").setAttribute("aria-label", r.nome + " tem " + fmt.numero(hoje) + " instalações; cidades parecidas têm cerca de " +
      fmt.numero(ref) + ".");
    el("ipne-posicao").textContent = fmt.numero(ipne.posicao) + "º de " + fmt.numero(ipne.total) + " em nota de oportunidade";
  }

  // ⓘ: explicação da nota ali mesmo, sem sair da tela
  el("ipne-ajuda").innerHTML = SD.textos.comoLerNota;
  el("ipne-ajuda-botao").addEventListener("click", function () {
    var abrir = el("ipne-ajuda").hidden;
    el("ipne-ajuda").hidden = !abrir;
    this.setAttribute("aria-expanded", String(abrir));
  });

  // 3) Por que vender aqui: argumentos e alerta de contexto
  function renderPorQue(r) {
    var contexto = r.ipne && r.ipne.contexto;
    SD.preencheArgumentos(el("f-argumentos"), el("f-argumentos-lista"), r.argumentos);
    el("f-oport-contexto").hidden = !contexto;
    el("f-oport-contexto").textContent = contexto || "";
    el("f-porque").hidden = el("f-argumentos").hidden && !contexto;
  }

  // 4) Confirmação por Machine Learning: o veredito uma vez e as duas leituras de MW lado a lado
  function mw(v) { return fmt.numero(v, v >= 100 ? 0 : 1) + " MW"; }

  function mostraLeitura(id, valor, sub) {
    el(id).textContent = valor;
    el(id + "-sub").textContent = sub;
  }

  var ultimoResumo = null;

  function renderML(r) {
    ultimoResumo = r;
    var T = SD.textos.ml, ml = r.ml, ipne = r.ipne;
    var aviso = el("f-ml-aviso");
    var tom = ipne && ipne.concordam ? "confirmado" : ipne && ipne.discordam ? "alerta" : "neutro";
    SD.preencheVeredito(el("f-veredito"), ml ? r.veredito_modelos : null, tom);
    el("f-ml").hidden = !ml;
    if (!ml) {
      aviso.hidden = false;
      aviso.textContent = r.tipo === "uf" ? T.semModeloUF : T.semModelo;
      el("f-ml-nota").textContent = "";
      return;
    }
    // pela nota: potencial a instalar (MW) para chegar ao nível de cidades parecidas
    if (!ipne) mostraLeitura("f-leitura-nota", "–", "sem nota");
    else if (ipne.em_linha) mostraLeitura("f-leitura-nota", "Nenhum", "no nível de cidades parecidas");
    else if (ipne.espaco > 0 && ipne.espaco_kw > 0) mostraLeitura("f-leitura-nota", texto(fmt.potencia(ipne.espaco_kw)), T.aInstalar);
    else mostraLeitura("f-leitura-nota", "Nenhum", "já passou de cidades parecidas");
    // pelo ML: estimativa - instalada; negativo = já instalou mais do que o modelo estima
    el("f-leitura-ml-rotulo").textContent = T.peloML(ml.algoritmo);
    if (ml.potencial_adicional_mw > 0) mostraLeitura("f-leitura-ml", mw(ml.potencial_adicional_mw), T.aInstalar);
    else mostraLeitura("f-leitura-ml", "Nenhum", mw(-ml.potencial_adicional_mw) + " acima da estimativa");
    // acima de 1 milhão a frase dos dois modelos já é o aviso de confiabilidade
    aviso.hidden = ml.confiavel || !!r.veredito_modelos;
    aviso.textContent = T.poucoConfiavel;
    el("f-ml-nota").textContent = "Potência instalada hoje: " + mw(ml.instalada_mw) + ". O modelo estima " + mw(ml.estimada_mw) +
      " para o perfil da cidade (população, renda, PIB, domicílios, empresas e sol)" +
      (metricasML ? ", com erro médio de " + fmt.numero(metricasML.erro_medio_mw, 1) + " MW em cidades fora do treino." : ".");
  }

  // métricas do modelo, buscadas uma vez para a nota de rodapé
  var metricasML = null;
  SD.api("/modelo").then(function (m) {
    metricasML = m.ml && m.ml.erro_medio_mw != null ? m.ml : null;
    if (ultimoResumo) renderML(ultimoResumo);  // a ficha pode ter chegado antes das métricas
  }).catch(function () { /* nota fica sem o erro médio */ });

  // 5) Mercado hoje
  function renderMercado(r) {
    var anoAnt = r.referencias.ano_completo - 1;
    var dInst = r.crescimento_instalacoes_pct != null ? fmt.variacao(r.crescimento_instalacoes_pct) + " vs. " + anoAnt : "";
    var dPot = r.crescimento_potencia_pct != null ? fmt.variacao(r.crescimento_potencia_pct) + " vs. " + anoAnt : "";
    preenche(el("m-inst"), fmt.compacto(r.instalacoes), dInst);
    preenche(el("m-pot"), fmt.potencia(r.potencia_kw), dPot);
    preenche(el("m-mil"), { valor: fmt.numero(r.inst_por_mil_hab, 1), unidade: "inst." });
    preenche(el("m-hab"), { valor: fmt.numero(r.kw_por_hab, 2), unidade: "kW" });
  }

  // 6) A cidade (ou o estado)
  function renderCidade(r) {
    el("cidade-titulo").textContent = r.tipo === "uf" ? "O estado" : "A cidade";
    el("f-pop").textContent = texto(fmt.compacto(r.populacao));
    el("f-dom").textContent = r.domicilios != null ? texto(fmt.compacto(r.domicilios)) : "–";
    el("f-renda").textContent = r.renda_pc != null ? "R$ " + fmt.numero(r.renda_pc) + "/mês" : "–";
    el("f-pib").textContent = fmt.reaisMil(r.pib_mil_reais);
    el("f-pibpc").textContent = r.pib_per_capita != null ? "R$ " + texto(fmt.compacto(r.pib_per_capita)) : "–";
    el("f-mildom").textContent = r.inst_por_mil_domicilios != null ? fmt.numero(r.inst_por_mil_domicilios, 1) : "–";
    el("f-uc").textContent = r.uc_recebem_credito != null ? fmt.numero(r.uc_recebem_credito) : "–";

    // Irradiação: kWh/m²/dia e comparação com a média brasileira das sedes municipais
    if (r.irradiacao_kwh_m2_dia != null) {
      el("f-irr").textContent = fmt.numero(r.irradiacao_kwh_m2_dia, 2) + " kWh/m²" + (r.irradiacao_estimada ? " (estimada)" : "");
      var rel = r.irradiacao_kwh_m2_dia / IRRADIACAO_MEDIA_BRASIL - 1;
      el("f-irr-comp").textContent = Math.abs(rel) < 0.02 ? "Na média"
        : Math.round(Math.abs(rel) * 100) + "% " + (rel > 0 ? "mais sol" : "menos sol");
    } else {
      el("f-irr").textContent = "–";
      el("f-irr-comp").textContent = "–";
    }
    el("f-irr-nota").textContent = "INPE, Atlas Brasileiro de Energia Solar 2017 (irradiação global horizontal)" +
      (r.irradiacao_estimada ? ". Sem medição para este município: média do estado." : ".") +
      (r.tipo === "uf" ? " Média dos municípios, ponderada pela população." : "");
  }

  function renderFicha(r, serieNova) {
    renderCabecalho(r);
    renderResposta(r);
    renderPorQue(r);
    renderML(r);
    renderMercado(r);
    serie = serieNova;
    renderGrafico();
    renderCidade(r);
    el("f-semelhantes").hidden = r.tipo !== "municipio";
    el("rodape").textContent = SD.textos.ressalva + " " + SD.local.rotulo(r) + " · " + SD.linhaFonte(r.referencias) + ".";
  }

  // ---------- 7) Cidades com perfil semelhante (Brasil todo), buscadas só quando o usuário pede ----------

  var controleSem = null;

  function fechaSemelhantes() {
    if (controleSem) controleSem.abort();
    el("semelhantes").hidden = true;
    el("sem-lista").innerHTML = "";
    el("sem-botao").setAttribute("aria-expanded", "false");
  }

  function linhaSemelhante(m) {
    var li = document.createElement("li");
    var a = document.createElement("a");
    a.className = "similar__item";
    a.href = SD.explorar.link({ tipo: "municipio", codigo: m.codigo });
    a.addEventListener("click", function (ev) {
      // dentro do Explorar, abre sem recarregar a página
      if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
      ev.preventDefault();
      abreFicha({ tipo: "municipio", codigo: m.codigo, nome: m.nome, uf: m.uf }, "semelhantes");
    });
    var detalhes = [texto(fmt.compacto(m.populacao)) + " hab."];
    if (m.renda_pc != null) detalhes.push("renda R$ " + fmt.numero(m.renda_pc) + "/mês");
    if (m.inst_por_mil_hab != null) detalhes.push(fmt.numero(m.inst_por_mil_hab, 1) + " inst./mil hab.");
    a.innerHTML = '<span><span class="results__name">' + SD.escapa(m.nome + ", " + m.uf) + "</span>" +
      '<span class="similar__meta">' + SD.escapa(detalhes.join(" · ")) + "</span></span>" +
      (m.ipne != null ? '<span class="results__score" title="' + SD.escapa(m.nivel) + '">Nota ' + m.ipne + "</span>"
        : '<span class="results__kind">Sem nota</span>');
    li.appendChild(a);
    return li;
  }

  el("sem-botao").addEventListener("click", function () {
    if (!el("semelhantes").hidden) { fechaSemelhantes(); return; }
    var r = ultimoResumo;
    if (!r) return;
    el("semelhantes").hidden = false;
    el("sem-botao").setAttribute("aria-expanded", "true");
    el("sem-nota").textContent = SD.textos.semelhantes(r.nome);
    el("sem-lista").innerHTML = '<li class="results__empty">Buscando…</li>';
    controleSem = new AbortController();
    SD.api("/municipios/" + encodeURIComponent(r.codigo) + "/semelhantes", { signal: controleSem.signal })
      .then(function (itens) {
        var lista = el("sem-lista");
        lista.innerHTML = "";
        if (!itens.length) {
          lista.innerHTML = '<li class="results__empty">Sem dados suficientes para comparar este município.</li>';
          return;
        }
        var frag = document.createDocumentFragment();
        itens.forEach(function (m) { frag.appendChild(linhaSemelhante(m)); });
        lista.appendChild(frag);
      })
      .catch(function (e) {
        if (e.name !== "AbortError") el("sem-lista").innerHTML = '<li class="results__empty">' + SD.escapa(e.message) + "</li>";
      });
  });

  // ---------- Gráfico de evolução (SVG), com a tabela equivalente para leitor de tela ----------

  var ANOS_NO_GRAFICO = 7;
  var serie = [];
  var metricaGrafico = "acumulado";
  var W = 320, BASE = 150, TOPO = 26, LARGURA = 20;

  function passoBonito(max) {
    var bruto = max / 2, mag = Math.pow(10, Math.floor(Math.log10(bruto || 1)));
    var n = bruto / mag;
    return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * mag;
  }

  function rotuloValor(v) {
    return metricaGrafico === "acumulado" ? texto(fmt.compacto(v)) : texto(fmt.potencia(v));
  }

  function renderGrafico() {
    var completos = serie.filter(function (p) { return !p.parcial; }).slice(-ANOS_NO_GRAFICO);
    var svg = el("grafico");
    if (!completos.length) {
      svg.innerHTML = '<text class="grid-label grid-label--start" x="0" y="90">Sem instalações registradas</text>';
      el("evolucao-legenda").textContent = "";
      el("tabela-corpo").innerHTML = "";
      return;
    }
    var valores = completos.map(function (p) { return p[metricaGrafico]; });
    var max = Math.max.apply(null, valores) || 1;
    var escala = (BASE - TOPO) / max;
    var passo = passoBonito(max);
    var slot = W / completos.length;
    var partes = ['<line class="grid-line" x1="0" x2="320" y1="150" y2="150"/>'];

    // linhas perto do topo colidiriam com o rótulo da última barra
    for (var t = passo; t <= max * 0.85; t += passo) {
      var y = (BASE - t * escala).toFixed(1);
      partes.push('<line class="grid-line" x1="0" x2="320" y1="' + y + '" y2="' + y + '"/>');
      partes.push('<text class="grid-label grid-label--start" x="0" y="' + (y - 6) + '">' + rotuloValor(t) + "</text>");
    }

    completos.forEach(function (p, i) {
      var v = p[metricaGrafico], h = Math.max(v * escala, v > 0 ? 2 : 0);
      var x = slot * i + (slot - LARGURA) / 2, topo = BASE - h, r = Math.min(2, h / 2);
      var ultimo = i === completos.length - 1;
      var d = "M" + x.toFixed(1) + " 150V" + (topo + r).toFixed(1) + "Q" + x.toFixed(1) + " " + topo.toFixed(1) + " " + (x + r).toFixed(1) + " " + topo.toFixed(1) +
        "H" + (x + LARGURA - r).toFixed(1) + "Q" + (x + LARGURA).toFixed(1) + " " + topo.toFixed(1) + " " + (x + LARGURA).toFixed(1) + " " + (topo + r).toFixed(1) + "V150Z";
      var cx = (x + LARGURA / 2).toFixed(1);
      partes.push('<path class="bar' + (ultimo ? " bar--current" : "") + '" d="' + d + '"><title>' + p.ano + ": " + rotuloValor(v) + "</title></path>");
      partes.push('<text class="axis-label' + (ultimo ? " axis-label--current" : "") + '" x="' + cx + '" y="170">' + p.ano + "</text>");
      if (ultimo) partes.push('<text class="value-label" x="' + cx + '" y="' + Math.max(topo - 8, 10).toFixed(1) + '">' + rotuloValor(v) + "</text>");
    });
    svg.innerHTML = partes.join("");

    var nome = metricaGrafico === "acumulado" ? "Instalações acumuladas" : "Potência acumulada";
    var primeiro = completos[0].ano, ultimoAno = completos[completos.length - 1].ano;
    el("evolucao-legenda").textContent = nome + ", " + primeiro + " a " + ultimoAno + " · por data de atualização cadastral na ANEEL";
    el("tabela-legenda").textContent = nome + " por ano";
    el("tabela-col").textContent = metricaGrafico === "acumulado" ? "Instalações" : "Potência";
    el("tabela-corpo").innerHTML = completos.map(function (p) {
      return "<tr><td>" + p.ano + "</td><td>" + rotuloValor(p[metricaGrafico]) + "</td></tr>";
    }).join("");
  }

  document.querySelectorAll("#evolucao-toggle button").forEach(function (b) {
    b.addEventListener("click", function () {
      metricaGrafico = b.dataset.metrica;
      document.querySelectorAll("#evolucao-toggle button").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      renderGrafico();
    });
  });

  // ---------- Carga ----------

  // Local pedido pela URL: indicadores.html?m=<código IBGE> ou ?uf=<sigla> (Início, Rankings, semelhantes, links compartilhados)
  function localDaURL() {
    var params = new URLSearchParams(location.search);
    if (params.get("m")) return { tipo: "municipio", codigo: params.get("m"), nome: "", uf: "" };
    if (params.get("uf")) return { tipo: "uf", codigo: params.get("uf").toUpperCase(), nome: "", uf: params.get("uf").toUpperCase() };
    return null;
  }

  function carrega(alvo, rolar) {
    var ficha = el("ficha");
    aberto = alvo;
    modoFicha(true);
    fechaSemelhantes();
    if (controle) controle.abort();
    controle = new AbortController();
    var opcoes = { signal: controle.signal };
    ficha.setAttribute("aria-busy", "true");
    el("erro").hidden = true;
    el("ficha-titulo").textContent = alvo.nome ? SD.local.rotulo(alvo) : "Carregando…";
    // distância e "Tornar minha base" só voltam quando a ficha nova chegar
    el("ficha-base").hidden = true;
    el("ficha-dist").hidden = true;
    if (rolar) rolaParaFicha();

    // distância até a base (só entre municípios diferentes)
    var base = SD.local.escolhido() ? SD.local.atual() : null;
    var caminho = SD.local.caminho(alvo);
    var comBase = alvo.tipo === "municipio" && base && base.tipo === "municipio" && !SD.local.mesmo(base, alvo)
      ? "?base=" + encodeURIComponent(base.codigo) : "";
    Promise.all([SD.api(caminho + comBase, opcoes), SD.api(caminho + "/historico", opcoes)])
      .then(function (res) {
        var r = res[0];
        aberto = { tipo: r.tipo, codigo: r.codigo, nome: r.nome, uf: r.uf };
        SD.explorar.escolhe(aberto);
        // a URL fica com o código como a API devolve (ex.: ?uf=sp vira ?uf=SP)
        history.replaceState(null, "", SD.explorar.link(aberto));
        renderRecentes();
        // estado aberto: o mapa entra nele. Município de outro estado com o mapa aberto num estado: o mapa acompanha.
        if (r.tipo === "uf") entraNoEstado(r.codigo);
        else if (dentro && dentro !== r.uf) entraNoEstado(r.uf);
        else marcaNoMapa();
        el("ficha-titulo").textContent = SD.local.rotulo(r);
        document.title = SD.local.rotulo(r) + " · Explorar · SolarData";
        renderFicha(r, res[1]);
        ficha.setAttribute("aria-busy", "false");
      })
      .catch(function (e) {
        if (e.name === "AbortError") return;
        ficha.setAttribute("aria-busy", "false");
        el("erro").hidden = false;
        if (e.status === 404 || e.status === 422) {
          // link inválido (código inexistente ou malformado): volta ao mapa, com a URL limpa
          fechaFicha(false);
          history.replaceState(null, "", "indicadores.html");
          el("erro").textContent = "Local não encontrado. Busque outro acima.";
        } else {
          // rede ou API iniciando: a URL fica, para recarregar tentar de novo
          modoFicha(false);
          el("erro").textContent = e.message;
        }
      });
  }

  // Voltar/avançar do navegador: abre a ficha da URL, ou volta ao mapa
  window.addEventListener("popstate", function () {
    var alvo = localDaURL();
    if (alvo) carrega(alvo, false);
    else fechaFicha(false);
  });

  // Entrada: a ficha da URL; sem ela, a última ficha aberta; sem nenhuma, busca e mapa
  var inicial = localDaURL();
  if (!inicial && SD.explorar.atual()) {
    inicial = SD.explorar.atual();
    history.replaceState(null, "", SD.explorar.link(inicial));
  }
  if (inicial) {
    descobrir.open = false;
    carrega(inicial, false);
  } else {
    modoFicha(false);
  }
  renderRecentes();
})();
