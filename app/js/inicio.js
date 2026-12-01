/* Início: a ficha da base (nota de oportunidade, indicadores e evolução) e, abaixo, onde vender perto dela */
(function () {
  "use strict";
  if (!SD.sessao.exige()) return;

  var fmt = SD.fmt, el = SD.el, texto = SD.fmt.texto;
  var ANOS_NO_GRAFICO = 7;
  var serie = [];
  var metrica = "acumulado";

  var usuario = SD.sessao.usuario();
  if (usuario) el("avatar").textContent = fmt.iniciais(usuario.nome);

  function mostraLocal(l) {
    el("place-nome").textContent = l.nome;
    el("place-uf").textContent = l.tipo === "uf" ? "" : l.uf;
    el("place").setAttribute("aria-label", "Trocar local. Atual: " + SD.local.rotulo(l));
  }

  // Depois da escolha: se ela veio das boas-vindas (botão agora oculto), o foco vai para o nome da cidade no topo
  function aoEscolher() {
    var deBoasVindas = !el("boas-vindas").hidden;
    // a escolha da pessoa vence um link direto que ainda estava carregando
    if (doLink) {
      doLink = null;
      history.replaceState(null, "", "inicio.html");
    }
    carrega();
    if (deBoasVindas) el("place").focus();
  }

  function trocaLocal() {
    SD.abreSeletor(aoEscolher);
  }

  // Sem cidade-base escolhida: boas-vindas no lugar da ficha e das oportunidades
  function boasVindas(ativo) {
    el("boas-vindas").hidden = !ativo;
    el("conteudo").hidden = ativo;
    el("perto").hidden = ativo;
    el("place").hidden = ativo;
    el("titulo-inicio").hidden = !ativo;
    if (ativo) {
      el("fonte").textContent = "";
      document.title = "Início · SolarData";
    }
  }

  el("place").addEventListener("click", trocaLocal);
  el("boas-vindas-escolher").addEventListener("click", trocaLocal);
  el("perto-definir").addEventListener("click", trocaLocal);

  // ---------- Oportunidades perto de você ----------
  // Base municipal: os 5 com mais potencial a instalar (MW) no raio. Estado: os 5 do estado. Sem base escolhida: os 5 do Brasil.

  var controlePerto = null;

  function marcaRaio(r) {
    document.querySelectorAll("#perto-raio button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.raio) === r));
    });
  }

  function carregaPerto() {
    var base = SD.local.escolhido() ? SD.local.atual() : null;
    var raio = SD.raio.atual();
    var caminho = "/rankings?tipo=espaco&limite=5";
    var lista = el("perto-lista"), completo = "rankings.html?porte=0";

    el("perto-raio").hidden = !base || base.tipo !== "municipio";
    el("perto-definir").hidden = !!base;
    el("perto-erro").hidden = true;
    if (!base) {
      el("perto-titulo").textContent = "Oportunidades no Brasil";
      el("perto-base").textContent = "Cidades com mais potencial a instalar. Defina sua base para ver as mais perto de você.";
    } else if (base.tipo === "uf") {
      el("perto-titulo").textContent = "Oportunidades em " + base.nome;
      el("perto-base").textContent = "Cidades do estado com mais potencial a instalar.";
      caminho += "&uf=" + encodeURIComponent(base.codigo);
      completo = "rankings.html?uf=" + encodeURIComponent(base.codigo);
    } else {
      el("perto-titulo").textContent = "Oportunidades perto de você";
      el("perto-base").textContent = "Mais potencial a instalar a até " + raio + " km de " + SD.local.rotulo(base) + ".";
      caminho += "&base=" + encodeURIComponent(base.codigo) + "&raio_km=" + raio;
      completo = "rankings.html?perto=1";
      marcaRaio(raio);
    }
    el("perto-completo").href = completo;

    // trocar raio ou local antes da resposta chegar: a resposta antiga não pode sobrescrever a nova
    if (controlePerto) controlePerto.abort();
    controlePerto = new AbortController();
    lista.setAttribute("aria-busy", "true");
    SD.api(caminho, { signal: controlePerto.signal })
      .then(function (itens) {
        lista.innerHTML = "";
        if (!itens.length) {
          lista.innerHTML = '<li class="empty-state">Nenhuma cidade com potencial a instalar' +
            (base && base.tipo === "municipio" ? " a até " + raio + " km. Tente um raio maior." : " aqui.") + "</li>";
        } else {
          SD.preencheMunicipios(lista, itens, "espaco", true);
        }
        lista.setAttribute("aria-busy", "false");
      })
      .catch(function (e) {
        if (e.name === "AbortError") return;
        lista.innerHTML = "";
        lista.setAttribute("aria-busy", "false");
        el("perto-erro").hidden = false;
        el("perto-erro").textContent = e.status === 404 ? "Sua base não foi encontrada. Toque no nome no topo para escolher outra."
          : e.status === 422 ? "Sem localização para " + SD.local.rotulo(base) + ": não dá para calcular distâncias. Escolha outra base no topo."
          : e.message;
      });
  }

  document.querySelectorAll("#perto-raio button").forEach(function (b) {
    b.addEventListener("click", function () {
      var r = Number(b.dataset.raio);
      if (r === SD.raio.atual()) return;
      SD.raio.escolhe(r);
      carregaPerto();
    });
  });

  // ---------- Indicadores ----------

  function preenche(dd, par, delta) {
    dd.innerHTML = "";
    if (par.prefixo) dd.insertAdjacentHTML("beforeend", '<span class="unit unit--pre">' + par.prefixo + "</span>");
    dd.appendChild(document.createTextNode(par.valor));
    if (par.unidade) dd.insertAdjacentHTML("beforeend", '<span class="unit">' + SD.escapa(par.unidade) + "</span>");
    if (delta) dd.insertAdjacentHTML("beforeend", '<span class="delta">' + SD.escapa(delta) + "</span>");
  }

  function renderResumo(r) {
    var anoAnt = r.referencias.ano_completo - 1;
    var dInst = r.crescimento_instalacoes_pct != null ? fmt.variacao(r.crescimento_instalacoes_pct) + " vs. " + anoAnt : "";
    var dPot = r.crescimento_potencia_pct != null ? fmt.variacao(r.crescimento_potencia_pct) + " vs. " + anoAnt : "";

    fechaSemelhantes();
    preenche(el("m-inst"), fmt.compacto(r.instalacoes), dInst);
    preenche(el("m-pot"), fmt.potencia(r.potencia_kw), dPot);
    preenche(el("m-mil"), { valor: fmt.numero(r.inst_por_mil_hab, 1), unidade: "inst." });
    preenche(el("m-hab"), { valor: fmt.numero(r.kw_por_hab, 2), unidade: "kW" });
    preenche(el("m-pop"), fmt.compacto(r.populacao));
    var pib = fmt.compacto(r.pib_mil_reais * 1000);
    preenche(el("m-pib"), { prefixo: "R$", valor: pib.valor, unidade: pib.unidade });

    var ipne = r.ipne;
    el("ipne-contexto").hidden = true;
    SD.preencheVeredito(el("ipne-veredito"), r.veredito_modelos, ipne && ipne.discordam);
    SD.preencheArgumentos(el("argumentos"), el("argumentos-lista"), r.argumentos);
    if (ipne) {
      el("ipne-valor").textContent = ipne.score;
      el("ipne-nivel").textContent = ipne.nivel;
      renderComparacao(r, ipne);
    } else {
      el("ipne-valor").textContent = "–";
      el("ipne-nivel").textContent = "";
      el("ipne-manchete").textContent = "";
      el("ipne-compare").hidden = true;
      el("ipne-leitura").innerHTML = SD.textos.semNota(r);
    }
    // pares do Brasil todo existem para qualquer município, mesmo sem nota (DF)
    atual = r;
    el("ipne-links").hidden = r.tipo !== "municipio";
    el("ipne-posicao").hidden = !ipne;

    el("fonte").textContent = SD.linhaFonte(r.referencias);
  }

  // ---------- Nota de oportunidade: hoje x cidades parecidas ----------
  // Manchete, nível e alerta de contexto vêm prontos da API (mesmo texto no web e no mobile).

  var atual = null;

  // ⓘ: explicação da nota ali mesmo, sem sair da tela
  el("ipne-ajuda").innerHTML = SD.textos.comoLerNota;
  el("ipne-ajuda-botao").addEventListener("click", function () {
    var abrir = el("ipne-ajuda").hidden;
    el("ipne-ajuda").hidden = !abrir;
    this.setAttribute("aria-expanded", String(abrir));
  });

  // ---------- Cidades com perfil semelhante (Brasil todo), buscadas só quando o usuário pede ----------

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
    var r = atual;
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

  function renderComparacao(r, ipne) {
    var hoje = r.instalacoes, ref = ipne.referencia;
    el("ipne-manchete").textContent = ipne.manchete;

    // Barras na mesma escala; a maior ocupa a largura toda
    var max = Math.max(hoje, ref) || 1;
    var barra = function (id, valor, rotulo) {
      var b = el(id);
      b.style.width = Math.max(valor / max * 100, valor > 0 ? 1.5 : 0) + "%";
      b.title = rotulo + ": " + fmt.numero(valor) + " instalações";
      el(id + "-v").textContent = texto(fmt.compacto(valor));
    };
    barra("cmp-hoje", hoje, "Hoje");
    barra("cmp-ref", ref, "Cidades parecidas");
    var cmp = el("ipne-compare");
    cmp.hidden = false;
    cmp.setAttribute("aria-label", r.nome + " tem " + fmt.numero(hoje) + " instalações; cidades parecidas têm cerca de " +
      fmt.numero(ref) + ".");

    el("ipne-leitura").textContent = "";
    el("ipne-posicao").textContent = fmt.numero(ipne.posicao) + "º de " + fmt.numero(ipne.total) + " em nota de oportunidade";
    el("ipne-posicao").href = "rankings.html?porte=0&ordem=oportunidade";

    var contexto = el("ipne-contexto");
    contexto.hidden = !ipne.contexto;
    contexto.textContent = ipne.contexto || "";
  }

  // ---------- Gráfico de barras (SVG) ----------

  var W = 320, BASE = 150, TOPO = 26, LARGURA = 20;

  function passoBonito(max) {
    var bruto = max / 2, mag = Math.pow(10, Math.floor(Math.log10(bruto || 1)));
    var n = bruto / mag;
    return (n >= 5 ? 5 : n >= 2 ? 2 : 1) * mag;
  }

  function rotuloValor(v) {
    return metrica === "acumulado" ? texto(fmt.compacto(v)) : texto(fmt.potencia(v));
  }

  function renderGrafico() {
    var completos = serie.filter(function (p) { return !p.parcial; }).slice(-ANOS_NO_GRAFICO);
    var svg = el("grafico");
    if (!completos.length) {
      svg.innerHTML = '<text class="grid-label grid-label--start" x="0" y="90">Sem instalações registradas</text>';
      return;
    }
    var valores = completos.map(function (p) { return p[metrica]; });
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
      var v = p[metrica], h = Math.max(v * escala, v > 0 ? 2 : 0);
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

    var nome = metrica === "acumulado" ? "Instalações acumuladas" : "Potência acumulada";
    var primeiro = completos[0].ano, ultimoAno = completos[completos.length - 1].ano;
    el("evolucao-legenda").textContent = nome + ", " + primeiro + " a " + ultimoAno + " · por data de atualização cadastral na ANEEL";
    el("tabela-legenda").textContent = nome + " por ano";
    el("tabela-col").textContent = metrica === "acumulado" ? "Instalações" : "Potência";
    el("tabela-corpo").innerHTML = completos.map(function (p) {
      return "<tr><td>" + p.ano + "</td><td>" + rotuloValor(p[metrica]) + "</td></tr>";
    }).join("");
  }

  document.querySelectorAll("#evolucao-toggle button").forEach(function (b) {
    b.addEventListener("click", function () {
      metrica = b.dataset.metrica;
      document.querySelectorAll("#evolucao-toggle button").forEach(function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      renderGrafico();
    });
  });

  // ---------- Carga ----------

  var controle = null;

  // Link direto: inicio.html?m=<código IBGE> ou ?uf=<sigla> (usado pelos rankings e para compartilhar)
  var params = new URLSearchParams(location.search);
  var doLink = params.get("m") ? { tipo: "municipio", codigo: params.get("m"), nome: "Carregando", uf: "" }
    : params.get("uf") ? { tipo: "uf", codigo: params.get("uf").toUpperCase(), nome: "Carregando", uf: params.get("uf").toUpperCase() }
    : null;

  function carrega() {
    var local = doLink || (SD.local.escolhido() ? SD.local.atual() : null);
    boasVindas(!local);
    if (!local) return;
    mostraLocal(local);
    // com link direto, a lista espera o link virar a base escolhida
    if (!doLink) carregaPerto();
    // cancela a carga anterior se o usuário trocar de local antes de ela terminar
    if (controle) controle.abort();
    controle = new AbortController();
    var opcoes = { signal: controle.signal };
    el("conteudo").setAttribute("aria-busy", "true");
    el("erro").hidden = true;

    var caminho = SD.local.caminho(local);
    Promise.all([SD.api(caminho, opcoes), SD.api(caminho + "/historico", opcoes)])
      .then(function (res) {
        var r = res[0];
        if (doLink) {
          // o link vira a escolha atual; a URL volta a ser limpa
          SD.local.escolhe({ tipo: r.tipo, codigo: r.codigo, nome: r.nome, uf: r.uf });
          mostraLocal(SD.local.atual());
          history.replaceState(null, "", "inicio.html");
          doLink = null;
          carregaPerto();
        }
        document.title = (r.tipo === "uf" ? r.nome : r.nome + ", " + r.uf) + " · SolarData";
        renderResumo(r);
        serie = res[1];
        renderGrafico();
        el("conteudo").setAttribute("aria-busy", "false");
      })
      .catch(function (e) {
        if (e.name === "AbortError") return;
        if (doLink && e.status === 404) {
          // link inválido: descarta o link e volta à base escolhida; sem base, volta às boas-vindas.
          // Outros erros (rede, API iniciando) mantêm o link para que recarregar tente de novo.
          doLink = null;
          history.replaceState(null, "", "inicio.html");
          if (SD.local.escolhido()) carrega();
          else boasVindas(true);
        }
        el("erro").hidden = false;
        el("erro").textContent = e.status === 404
          ? "Local não encontrado. " + (el("place").hidden ? "Escolha sua cidade abaixo." : "Toque no nome no topo para escolher outro.")
          : e.message;
      });
  }

  carrega();

  // Logo após o cadastro (inicio.html?base=1): pergunta a base. Fechar = pular; as boas-vindas continuam na tela.
  if (params.get("base") === "1") {
    history.replaceState(null, "", "inicio.html");
    if (!SD.local.escolhido()) {
      SD.abreSeletor(aoEscolher, {
        titulo: "Onde fica sua base?",
        texto: "Mostramos as cidades com mais potencial a instalar perto dela.",
        pular: true
      });
      // pulou (ou Esc): o foco volta ao botão das boas-vindas em vez de se perder no body
      var dlg = document.querySelector("dialog.picker");
      if (dlg) dlg.addEventListener("close", function () {
        if (!el("boas-vindas").hidden) el("boas-vindas-escolher").focus();
      }, { once: true });
    }
  }
})();
