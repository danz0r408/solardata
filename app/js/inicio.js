/* Início: a base no topo, as 5 cidades com mais potencial a instalar perto dela (sem a própria base),
   uma linha-resumo da base e o atalho para a ficha completa, que fica no Explorar */
(function () {
  "use strict";
  if (!SD.sessao.exige()) return;

  var fmt = SD.fmt, el = SD.el;

  var usuario = SD.sessao.usuario();
  if (usuario) el("avatar").textContent = fmt.iniciais(usuario.nome);

  function mostraLocal(l) {
    el("place-nome").textContent = l.nome;
    el("place-uf").textContent = l.tipo === "uf" ? "" : l.uf;
    el("place").setAttribute("aria-label", "Trocar sua base. Atual: " + SD.local.rotulo(l));
  }

  // Depois da escolha: se ela veio das boas-vindas (botão agora oculto), o foco vai para o nome da base no topo
  function aoEscolher() {
    var deBoasVindas = !el("boas-vindas").hidden;
    carrega();
    if (deBoasVindas) el("place").focus();
  }

  function trocaLocal() {
    SD.abreSeletor(aoEscolher);
  }

  // Sem base escolhida: boas-vindas e, abaixo, uma prévia das oportunidades no Brasil
  function boasVindas(ativo) {
    el("boas-vindas").hidden = !ativo;
    el("place").hidden = ativo;
    el("titulo-inicio").hidden = !ativo;
    if (ativo) document.title = "Início · SolarData";
  }

  el("place").addEventListener("click", trocaLocal);
  el("boas-vindas-escolher").addEventListener("click", trocaLocal);

  // ---------- Oportunidades perto de você ----------
  // Base municipal: as 5 vizinhas com mais potencial a instalar (MW) no raio. Estado: as 5 do estado. Sem base: as 5 do Brasil.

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

    el("perto").hidden = false;
    el("perto-raio").hidden = !base || base.tipo !== "municipio";
    el("perto-erro").hidden = true;
    if (!base) {
      el("perto-titulo").textContent = "Oportunidades no Brasil";
      el("perto-base").textContent = "Cidades com mais potencial a instalar. Escolha sua cidade para ver as mais perto de você.";
    } else if (base.tipo === "uf") {
      el("perto-titulo").textContent = "Oportunidades em " + base.nome;
      el("perto-base").textContent = "Cidades do estado com mais potencial a instalar.";
      caminho += "&uf=" + encodeURIComponent(base.codigo);
      completo = "rankings.html?uf=" + encodeURIComponent(base.codigo);
    } else {
      el("perto-titulo").textContent = "Oportunidades perto de você";
      el("perto-base").textContent = "Mais potencial a instalar a até " + raio + " km de " + SD.local.rotulo(base) + ".";
      // a própria base fica fora: a lista é de vizinhas
      caminho += "&base=" + encodeURIComponent(base.codigo) + "&raio_km=" + raio + "&sem_base=true";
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

  // ---------- Resumo da base: "São Carlos · nota 92 · ≈48,9 MW a instalar" ----------

  var controle = null;

  function carregaResumo(base) {
    if (controle) controle.abort();
    controle = new AbortController();
    var bloco = el("resumo-base");
    bloco.setAttribute("aria-busy", "true");
    el("resumo-ficha").href = SD.explorar.link(base);
    el("erro").hidden = true;
    SD.api(SD.local.caminho(base), { signal: controle.signal })
      .then(function (r) {
        el("resumo-texto").textContent = SD.textos.resumoBase(r);
        bloco.hidden = false;
        bloco.setAttribute("aria-busy", "false");
        el("fonte").textContent = SD.linhaFonte(r.referencias);
        document.title = "Início · " + SD.local.rotulo(r) + " · SolarData";
      })
      .catch(function (e) {
        if (e.name === "AbortError") return;
        bloco.hidden = true;
        bloco.setAttribute("aria-busy", "false");
        el("erro").hidden = false;
        el("erro").textContent = e.status === 404 ? "Sua base não foi encontrada. Toque no nome no topo para escolher outra." : e.message;
      });
  }

  // ---------- Carga ----------

  function carrega() {
    var base = SD.local.escolhido() ? SD.local.atual() : null;
    boasVindas(!base);
    carregaPerto();
    if (!base) {
      if (controle) controle.abort();
      el("resumo-base").hidden = true;
      el("fonte").textContent = "";
      return;
    }
    mostraLocal(base);
    carregaResumo(base);
  }

  // Links antigos (inicio.html?m= ou ?uf=, de antes da ficha única): a ficha agora fica no Explorar
  var params = new URLSearchParams(location.search);
  if (params.get("m") || params.get("uf")) {
    location.replace(SD.explorar.link(params.get("m") ? { tipo: "municipio", codigo: params.get("m") } : { tipo: "uf", codigo: params.get("uf") }));
    return;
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
