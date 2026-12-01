// Explorar: a ficha única de um município ou estado (a mesma que o Início, os Rankings e as semelhantes abrem)
// e, para descobrir, busca, recentes e mapa. Com uma ficha aberta, ela vem primeiro e o mapa fica recolhido.
import { useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { api, estatico, ignoravel } from "../../lib/api";
import { useApp, useCores, useLocais } from "../../lib/estado";
import { caminho, compacto, mesmo, mw, numero, potencia, reaisMil, rotulo, semAcento, texto, variacao } from "../../lib/fmt";
import {
  COMO_LER_NOTA, fonteCurta, IRRADIACAO_MEDIA_BRASIL, ML, RESSALVA, semelhantes as textoSemelhantes, semNota,
} from "../../lib/textos";
import { FONTE, RAIO, rampa, T } from "../../lib/tema";
import { CampoBusca, Recentes, Resultados, useBusca } from "../../components/Busca";
import Grafico from "../../components/Grafico";
import MapaBrasil from "../../components/MapaBrasil";
import {
  Aviso, BotaoTexto, Campo, Carregando, Chip, ItemLista, Linha, MaisMenos, PorQueVender, Secao, Segmentado, semSeloModelos, Seta, Tela, Txt, Veredito,
} from "../../components/ui";

// Estados: mesmo critério do ranking de estados (kW de potencial por mil domicílios).
// Municípios dentro do estado: nota de oportunidade (0 a 100).
const METRICAS = {
  oportunidade: {
    nome: "Potencial (MW)", nomeMun: "Nota de oportunidade",
    campoUF: "kw_por_mil_domicilios", campoMun: "ipne",
    valorUF: (v) => numero(v, 0) + " kW por mil dom.", valorMun: (v) => numero(v, 0),
    topo: "Mais potencial por domicílio",
    legenda: "kW de potencial por mil domicílios. O Distrito Federal fica de fora (sem nota).",
    legendaMun: "Nota de oportunidade de cada cidade (0 a 100). Cor mais forte, menos explorada.",
  },
  adocao: {
    nome: "Onde já se vende mais", nomeMun: "Onde já se vende mais",
    campoUF: "inst_por_mil_hab", campoMun: "inst_por_mil_hab",
    valorUF: (v) => numero(v, 1) + " por mil hab.", valorMun: (v) => numero(v, 1) + " por mil hab.",
    topo: "Onde já se vende mais",
    legenda: "Instalações solares por mil habitantes hoje (ANEEL). Mercado consolidado, não oportunidade.",
    legendaMun: "Instalações solares por mil habitantes hoje (ANEEL), em escala logarítmica.",
  },
};

const REGIOES = [
  { valor: "", titulo: "Brasil" }, { valor: "Norte", titulo: "Norte" }, { valor: "Nordeste", titulo: "Nordeste" },
  { valor: "Centro Oeste", titulo: "Centro-Oeste" }, { valor: "Sudeste", titulo: "Sudeste" }, { valor: "Sul", titulo: "Sul" },
];

const PASSO_MUN = 10;

// ---------- Ficha única (a mesma estrutura do site) ----------

function Metrica({ rotulo, par, delta, destaque }) {
  const c = useCores();
  return (
    <View style={{ flex: 1, minWidth: "45%", paddingVertical: 12 }}>
      <Txt variante="fraco">{rotulo}</Txt>
      {/* valor e unidade lado a lado (e não aninhados): no iOS o texto pequeno aninhado encolhe a linha do grande */}
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4, marginTop: 2 }}>
        {par.prefixo ? <Txt style={{ fontSize: T.sm, color: c.muted }}>{par.prefixo}</Txt> : null}
        <Txt style={{ fontFamily: FONTE.forte, fontSize: destaque ? T.xl : T.lg, letterSpacing: -0.3 }}>{par.valor}</Txt>
        {par.unidade ? <Txt style={{ fontSize: T.sm, color: c.muted }}>{par.unidade}</Txt> : null}
      </View>
      {delta ? <Txt variante="legenda" style={{ color: c.petrol, fontFamily: FONTE.media }}>{delta}</Txt> : null}
    </View>
  );
}

function Barra({ rotulo, valor, max, cor }) {
  const c = useCores();
  const largura = Math.max((valor / (max || 1)) * 100, valor > 0 ? 1.5 : 0);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 }}>
      <Txt variante="fraco" style={{ width: 128 }}>{rotulo}</Txt>
      <View style={{ flex: 1, height: 10, backgroundColor: c.track, borderRadius: 5 }}>
        <View style={{ width: largura + "%", height: 10, backgroundColor: cor, borderRadius: 5 }} />
      </View>
      <Txt style={{ fontFamily: FONTE.forte, minWidth: 56, textAlign: "right" }}>{texto(compacto(valor))}</Txt>
    </View>
  );
}

function ComoLer() {
  const router = useRouter();
  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      {COMO_LER_NOTA.map((paragrafo, i) => (
        <Txt key={i} variante="fraco">
          {paragrafo.map(([t, negrito], j) => (
            <Txt key={j} variante="fraco" style={negrito ? { fontFamily: FONTE.forte } : null}>{t}</Txt>
          ))}
        </Txt>
      ))}
      <Pressable onPress={() => router.navigate({ pathname: "/perfil", params: { secao: "como-ler" } })} accessibilityRole="link">
        <Txt variante="link">Metodologia completa</Txt>
      </Pressable>
    </View>
  );
}

function Semelhantes({ r, aoAbrir }) {
  const c = useCores();
  const [estado, setEstado] = useState({ itens: null, erro: null });
  useEffect(() => {
    const controle = new AbortController();
    api("/municipios/" + encodeURIComponent(r.codigo) + "/semelhantes", { signal: controle.signal })
      .then((itens) => setEstado({ itens, erro: null }))
      .catch((e) => { if (!ignoravel(e)) setEstado({ itens: null, erro: e.message }); });
    return () => controle.abort();
  }, [r.codigo]);

  return (
    <View style={{ marginTop: 4 }} accessibilityLiveRegion="polite">
      <Txt variante="legenda">{textoSemelhantes(r.nome)}</Txt>
      {estado.erro ? <Txt variante="fraco" style={{ marginTop: 8 }}>{estado.erro}</Txt> : null}
      {!estado.itens && !estado.erro ? <Carregando texto="Buscando…" /> : null}
      {estado.itens && !estado.itens.length ? (
        <Txt variante="fraco" style={{ marginTop: 8 }}>Sem dados suficientes para comparar este município.</Txt>
      ) : null}
      {(estado.itens || []).map((m) => {
        const detalhes = [texto(compacto(m.populacao)) + " hab."];
        if (m.renda_pc != null) detalhes.push("renda R$ " + numero(m.renda_pc) + "/mês");
        if (m.inst_por_mil_hab != null) detalhes.push(numero(m.inst_por_mil_hab, 1) + " inst./mil hab.");
        return (
          <Pressable
            key={m.codigo}
            accessibilityRole="button"
            accessibilityHint="Abre a ficha desta cidade"
            onPress={() => aoAbrir({ tipo: "municipio", codigo: m.codigo, nome: m.nome, uf: m.uf })}
            style={({ pressed }) => ({
              flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 11,
              borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.line, opacity: pressed ? 0.6 : 1,
            })}
          >
            <View style={{ flex: 1 }}>
              <Txt style={{ fontFamily: FONTE.media }}>{m.nome + ", " + m.uf}</Txt>
              <Txt variante="legenda">{detalhes.join(" · ")}</Txt>
            </View>
            {m.ipne != null
              ? <Txt style={{ fontFamily: FONTE.forte, color: c.petrol }}>Nota {m.ipne}</Txt>
              : <Txt variante="legenda">Sem nota</Txt>}
          </Pressable>
        );
      })}
    </View>
  );
}

// Uma das duas leituras de MW (pela nota / pelo Machine Learning)
function Leitura({ rotulo, valor, sub }) {
  const c = useCores();
  return (
    <View style={{ flex: 1, borderWidth: 1, borderColor: c.line, borderRadius: RAIO, backgroundColor: c.surface, padding: 12 }}
      accessible accessibilityLabel={rotulo + ": " + valor + (sub ? ", " + sub : "")}>
      <Txt variante="legenda">{rotulo}</Txt>
      <Txt style={{ fontFamily: FONTE.forte, fontSize: T.lg, marginTop: 4 }}>{valor}</Txt>
      {sub ? <Txt variante="legenda">{sub}</Txt> : null}
    </View>
  );
}

// Cabeçalho que abre e fecha um bloco ("A cidade", "Descobrir no mapa")
function Recolhivel({ titulo, dica, aberto, aoAlternar }) {
  const c = useCores();
  return (
    <Pressable onPress={aoAlternar} accessibilityRole="button" accessibilityState={{ expanded: aberto }}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1 }}>
        <Txt variante="secao" accessibilityRole="header">{titulo}</Txt>
        {dica ? <Txt variante="legenda">{dica}</Txt> : null}
      </View>
      <View style={{ transform: [{ rotate: aberto ? "180deg" : "0deg" }] }}><Seta cor={c.faint} tamanho={18} /></View>
    </Pressable>
  );
}

function Fechar({ cor }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth={1.6} strokeLinecap="round">
      <Path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  );
}

// memo: digitar no filtro de municípios ou mexer no mapa não redesenha a ficha (com o gráfico) a cada tecla
const Ficha = memo(function Ficha({ r, serie, metricasML, ehBase, aoTornarBase, aoFechar, aoAbrir }) {
  const c = useCores();
  const router = useRouter();
  const [ajuda, setAjuda] = useState(false);
  const [metrica, setMetrica] = useState("acumulado");
  const [verCidade, setVerCidade] = useState(false);
  const [verSemelhantes, setVerSemelhantes] = useState(false);
  const ipne = r.ipne, ml = r.ml;
  const argumentos = semSeloModelos(r.argumentos);
  const contexto = ipne && ipne.contexto;
  const tom = ipne && ipne.concordam ? "confirmado" : ipne && ipne.discordam ? "alerta" : "neutro";

  // pela nota: potencial a instalar (MW) para chegar ao nível de cidades parecidas
  let pelaNota = ["–", "sem nota"];
  if (ipne) {
    pelaNota = ipne.em_linha ? ["Nenhum", "no nível de cidades parecidas"]
      : ipne.espaco > 0 && ipne.espaco_kw > 0 ? [texto(potencia(ipne.espaco_kw)), ML.aInstalar]
        : ["Nenhum", "já passou de cidades parecidas"];
  }
  // pelo ML: estimativa - instalada; negativo = já instalou mais do que o modelo estima
  const peloML = !ml ? null : ml.potencial_adicional_mw > 0 ? [mw(ml.potencial_adicional_mw), ML.aInstalar]
    : ["Nenhum", mw(-ml.potencial_adicional_mw) + " acima da estimativa"];

  let irr = "–", irrComp = "–";
  if (r.irradiacao_kwh_m2_dia != null) {
    irr = numero(r.irradiacao_kwh_m2_dia, 2) + " kWh/m²" + (r.irradiacao_estimada ? " (estimada)" : "");
    const rel = r.irradiacao_kwh_m2_dia / IRRADIACAO_MEDIA_BRASIL - 1;
    irrComp = Math.abs(rel) < 0.02 ? "Na média" : Math.round(Math.abs(rel) * 100) + "% " + (rel > 0 ? "mais sol" : "menos sol");
  }
  const anoAnt = r.referencias.ano_completo - 1;
  const deltaInst = r.crescimento_instalacoes_pct != null ? variacao(r.crescimento_instalacoes_pct) + " vs. " + anoAnt : "";
  const deltaPot = r.crescimento_potencia_pct != null ? variacao(r.crescimento_potencia_pct) + " vs. " + anoAnt : "";

  return (
    <View>
      {/* 1) Cabeçalho: nome, distância da base e "Tornar minha base" */}
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12, marginTop: 24 }}>
        <View style={{ flex: 1 }}>
          <Txt variante="titulo" accessibilityRole="header">{rotulo(r)}</Txt>
          {ehBase ? <Txt variante="fraco" style={{ marginTop: 2 }} accessibilityLiveRegion="polite">Sua base</Txt>
            : r.distancia_km != null ? <Txt variante="fraco" style={{ marginTop: 2 }}>{"A " + numero(r.distancia_km) + " km da sua base"}</Txt> : null}
        </View>
        <Pressable onPress={aoFechar} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fechar a ficha e voltar ao mapa"
          style={({ pressed }) => ({ padding: 6, borderRadius: 20, backgroundColor: pressed ? c.track : "transparent" })}>
          <Fechar cor={c.muted} />
        </Pressable>
      </View>
      {!ehBase ? (
        <Pressable onPress={aoTornarBase} accessibilityRole="button"
          style={({ pressed }) => ({
            alignSelf: "flex-start", marginTop: 12, minHeight: 36, justifyContent: "center", paddingHorizontal: 14,
            borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: pressed ? c.track : c.surface,
          })}>
          <Txt style={{ fontFamily: FONTE.media, fontSize: T.sm, color: c.petrol }}>Tornar minha base</Txt>
        </Pressable>
      ) : null}

      {/* 2) Resposta: nota, nível, manchete em MW e hoje x cidades parecidas */}
      <View style={{ marginTop: 24 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Txt variante="rotulo">Nota de oportunidade</Txt>
          <Pressable
            onPress={() => setAjuda((a) => !a)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Como ler a nota de oportunidade"
            accessibilityState={{ expanded: ajuda }}
            style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: ajuda ? c.petrol : c.line, alignItems: "center", justifyContent: "center" }}
          >
            <Txt style={{ fontFamily: FONTE.forte, fontSize: 13, color: ajuda ? c.petrol : c.muted }}>i</Txt>
          </Pressable>
        </View>
        {ajuda ? <ComoLer /> : null}
        {ipne ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: 8 }}>
              <Txt style={{ fontFamily: FONTE.forte, fontSize: T.xxl, letterSpacing: -1, color: c.ink }}>{ipne.score}</Txt>
              <Txt variante="fraco">/ 100</Txt>
              <Txt style={{ fontFamily: FONTE.forte, color: c.amber, marginLeft: 8, flexShrink: 1 }}>{ipne.nivel}</Txt>
            </View>
            <Txt style={{ fontFamily: FONTE.media, marginTop: 4 }}>{ipne.manchete}</Txt>
            <View accessible accessibilityLabel={r.nome + " tem " + numero(r.instalacoes) + " instalações; cidades parecidas têm cerca de " + numero(ipne.referencia) + "."}
              style={{ marginTop: 8 }}>
              <Barra rotulo="Hoje" valor={r.instalacoes} max={Math.max(r.instalacoes, ipne.referencia)} cor={c.petrol} />
              <Barra rotulo="Cidades parecidas têm" valor={ipne.referencia} max={Math.max(r.instalacoes, ipne.referencia)} cor={c.bar} />
            </View>
            <Pressable onPress={() => router.navigate({ pathname: "/rankings", params: { porte: "0", uf: "", ordem: "oportunidade", perto: "0" } })}
              accessibilityRole="link" style={{ alignSelf: "flex-start", marginTop: 14 }}>
              <View style={{ backgroundColor: c.track, borderRadius: RAIO, paddingHorizontal: 10, paddingVertical: 6 }}>
                <Txt style={{ fontFamily: FONTE.media, fontSize: T.sm }}>
                  {numero(ipne.posicao) + "º de " + numero(ipne.total) + " em nota de oportunidade"}
                </Txt>
              </View>
            </Pressable>
          </>
        ) : <Aviso>{semNota(r)}</Aviso>}
      </View>

      {/* 3) Por que vender aqui: argumentos e alerta de contexto (sem o selo dos modelos) */}
      {argumentos.length || contexto ? (
        <Secao titulo="Por que vender aqui">
          <PorQueVender argumentos={argumentos} />
          {contexto ? <Aviso>{contexto}</Aviso> : null}
        </Secao>
      ) : null}

      {/* 4) Confirmação por Machine Learning: o veredito uma vez e as duas leituras de MW lado a lado */}
      <Secao titulo={ML.titulo}>
        {ml ? (
          <>
            <Veredito texto={r.veredito_modelos} tom={tom} style={{ marginTop: 0 }} />
            <View style={{ flexDirection: "row", gap: 12, marginTop: 12 }}>
              <Leitura rotulo={ML.pelaNota} valor={pelaNota[0]} sub={pelaNota[1]} />
              <Leitura rotulo={ML.peloML(ml.algoritmo)} valor={peloML[0]} sub={peloML[1]} />
            </View>
            {!ml.confiavel && !r.veredito_modelos ? <Aviso>{ML.poucoConfiavel}</Aviso> : null}
            <Txt variante="legenda" style={{ marginTop: 8 }}>
              {"Potência instalada hoje: " + mw(ml.instalada_mw) + ". O modelo estima " + mw(ml.estimada_mw) +
                " para o perfil da cidade (população, renda, PIB, domicílios, empresas e sol)" +
                (metricasML ? ", com erro médio de " + numero(metricasML.erro_medio_mw, 1) + " MW em cidades fora do treino." : ".")}
            </Txt>
          </>
        ) : <Aviso style={{ marginTop: 0 }}>{r.tipo === "uf" ? ML.semModeloUF : ML.semModelo}</Aviso>}
      </Secao>

      {/* 5) Mercado hoje: instalações, potência e evolução */}
      <Secao titulo="Mercado hoje">
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16 }}>
          <Metrica rotulo="Instalações" par={compacto(r.instalacoes)} delta={deltaInst} destaque />
          <Metrica rotulo="Potência instalada" par={potencia(r.potencia_kw)} delta={deltaPot} destaque />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line }}>
          <Metrica rotulo="Instalações por 1.000 hab." par={{ valor: numero(r.inst_por_mil_hab, 1), unidade: "inst." }} />
          <Metrica rotulo="Potência por habitante" par={{ valor: numero(r.kw_por_hab, 2), unidade: "kW" }} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20, marginBottom: 12 }}>
          <Txt variante="forte" accessibilityRole="header">Evolução</Txt>
        </View>
        <Segmentado
          opcoes={[{ valor: "acumulado", titulo: "Instalações" }, { valor: "potencia_kw_acumulada", titulo: "Potência" }]}
          valor={metrica}
          aoMudar={setMetrica}
        />
        <View style={{ marginTop: 16 }}>
          <Grafico serie={serie} metrica={metrica} />
        </View>
      </Secao>

      {/* 6) A cidade (ou o estado), recolhido */}
      <View style={{ marginTop: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: 8 }}>
        <Recolhivel titulo={r.tipo === "uf" ? "O estado" : "A cidade"} dica="População, renda, PIB e sol"
          aberto={verCidade} aoAlternar={() => setVerCidade((v) => !v)} />
        {verCidade ? (
          <View>
            <Linha rotulo="População" valor={texto(compacto(r.populacao))} />
            <Linha rotulo="Domicílios" valor={r.domicilios != null ? texto(compacto(r.domicilios)) : "–"} />
            <Linha rotulo="Renda domiciliar per capita" valor={r.renda_pc != null ? "R$ " + numero(r.renda_pc) + "/mês" : "–"} />
            <Linha rotulo="PIB" valor={reaisMil(r.pib_mil_reais)} />
            <Linha rotulo="PIB per capita" valor={r.pib_per_capita != null ? "R$ " + texto(compacto(r.pib_per_capita)) : "–"} />
            <Linha rotulo="Irradiação média diária" valor={irr} />
            <Linha rotulo="Sol comparado ao Brasil" valor={irrComp} />
            <Linha rotulo="Instalações por 1.000 domicílios" valor={r.inst_por_mil_domicilios != null ? numero(r.inst_por_mil_domicilios, 1) : "–"} />
            <Linha rotulo="Unidades que recebem crédito" valor={r.uc_recebem_credito != null ? numero(r.uc_recebem_credito) : "–"} ultima />
            <Txt variante="legenda" style={{ marginTop: 8 }}>
              {"INPE, Atlas Brasileiro de Energia Solar 2017" + (r.irradiacao_estimada ? ". Sem medição para este município: média do estado." : ".")}
            </Txt>
          </View>
        ) : null}
      </View>

      {/* 7) Cidades com perfil semelhante, sob demanda */}
      {r.tipo === "municipio" ? (
        <View style={{ marginTop: 8 }}>
          <Pressable onPress={() => setVerSemelhantes((v) => !v)} accessibilityRole="button"
            accessibilityState={{ expanded: verSemelhantes }} style={{ paddingVertical: 10 }}>
            <Txt variante="link">{verSemelhantes ? "Ocultar cidades com perfil semelhante" : "Ver cidades com perfil semelhante →"}</Txt>
          </Pressable>
          {verSemelhantes ? <Semelhantes r={r} aoAbrir={aoAbrir} /> : null}
        </View>
      ) : null}

      {/* 8) Rodapé: ressalva e fonte */}
      <Txt variante="legenda" style={{ marginTop: 20 }}>{RESSALVA + " " + rotulo(r) + " · " + fonteCurta(r.referencias)}</Txt>
    </View>
  );
});

// ---------- Tela ----------

export default function Explorar() {
  const app = useApp();
  const { explorar, local, escolhido } = useLocais();
  const ex = explorar || {};
  const c = useCores();
  const busca = useBusca();
  const scroll = useRef(null);
  const posicoes = useRef({ mapa: 0, ficha: 0 });
  const visto = useRef(0);

  const [estados, setEstados] = useState({});
  const [metrica, setMetrica] = useState("oportunidade");
  const [regiao, setRegiao] = useState("");
  const [dentro, setDentro] = useState(ex.tipo === "uf" ? ex.codigo : null);
  const [mun, setMun] = useState(null); // {sigla, paths, dados, erro}
  const [filtro, setFiltro] = useState("");
  const [limiteMun, setLimiteMun] = useState(PASSO_MUN);
  const [ficha, setFicha] = useState({ r: null, serie: null, erro: null });
  const [metricasML, setMetricasML] = useState(null);
  // com uma ficha aberta, o mapa fica recolhido em "Descobrir no mapa" (aberto quando a ficha veio do próprio mapa)
  const [mapaAberto, setMapaAberto] = useState(false);
  const cacheUF = useRef({});

  // busca, recentes e semelhantes: a ficha vem para o topo; do mapa: o mapa continua aberto
  const escolhe = useCallback((l, doMapa = false) => app.escolheExplorar(l, doMapa), [app]);

  // estados (cores do mapa) e métricas do modelo de ML, uma vez
  useEffect(() => {
    const controle = new AbortController();
    api("/ufs", { signal: controle.signal }).then((lista) => {
      const porSigla = {};
      lista.forEach((u) => { porSigla[u.codigo] = u; });
      setEstados(porSigla);
    }).catch((e) => { if (!ignoravel(e)) setFicha((f) => ({ ...f, erro: e.message })); });
    api("/modelo", { signal: controle.signal })
      .then((m) => setMetricasML(m.ml && m.ml.erro_medio_mw != null ? m.ml : null))
      .catch(() => { /* informação complementar */ });
    return () => controle.abort();
  }, []);

  // estado aberto na ficha: o mapa entra nele. Município de outro estado com o mapa aberto: o mapa acompanha.
  useEffect(() => {
    if (!explorar) return;
    if (explorar.tipo === "uf") setDentro(explorar.codigo);
    else setDentro((d) => (d && d !== explorar.uf ? explorar.uf : d));
  }, [ex.tipo, ex.codigo, ex.uf, app.pedidoExplorar]); // eslint-disable-line react-hooks/exhaustive-deps

  // ficha do local aberto (com a distância até a base, entre municípios diferentes)
  const comBase = escolhido && local.tipo === "municipio" && ex.tipo === "municipio" && !mesmo(local, ex)
    ? "?base=" + encodeURIComponent(local.codigo) : "";
  useEffect(() => {
    if (!explorar) return undefined; // sem ficha (fechada ou local inválido): o aviso de erro, se houver, continua
    // "Tornar minha base": os dados são os mesmos e a distância some; não busca de novo (nem pisca a ficha)
    if (!comBase && ficha.r && mesmo(ficha.r, explorar) && escolhido && mesmo(local, explorar)) return undefined;
    const controle = new AbortController();
    const opcoes = { signal: controle.signal };
    const rota = caminho(explorar);
    setFicha({ r: null, serie: null, erro: null });
    Promise.all([api(rota + comBase, opcoes), api(rota + "/historico", opcoes)])
      .then(([r, serie]) => setFicha({ r, serie, erro: null }))
      .catch((e) => {
        if (ignoravel(e)) return;
        if (e.status === 404 || e.status === 422) {
          // local que não existe mais: volta ao mapa com o aviso
          app.fechaExplorar();
          setFicha({ r: null, serie: null, erro: "Local não encontrado. Busque outro acima." });
        } else setFicha({ r: null, serie: null, erro: e.message });
      });
    return () => controle.abort();
  }, [ex.tipo, ex.codigo, comBase]); // eslint-disable-line react-hooks/exhaustive-deps

  // municípios do estado aberto (contornos do site + números da API), guardados para não baixar de novo
  useEffect(() => {
    setFiltro("");
    setLimiteMun(PASSO_MUN);
    if (!dentro) { setMun(null); return undefined; }
    let vivo = true;
    setMun({ sigla: dentro, paths: null, dados: null, erro: null });
    if (!cacheUF.current[dentro]) {
      const p = Promise.all([
        estatico("mapas/municipios/" + encodeURIComponent(dentro) + ".json"),
        api("/ufs/" + encodeURIComponent(dentro) + "/municipios"),
      ]).then(([paths, lista]) => {
        const dados = {};
        lista.forEach((m) => { dados[m.codigo] = m; });
        return { paths, dados, lista };
      });
      p.catch(() => { delete cacheUF.current[dentro]; }); // permite tentar de novo
      cacheUF.current[dentro] = p;
    }
    const sigla = dentro;
    cacheUF.current[sigla]
      .then((r) => { if (vivo) setMun({ sigla, ...r, erro: null }); })
      .catch((e) => { if (vivo && !ignoravel(e)) setMun({ sigla, paths: null, dados: null, erro: e.message }); });
    return () => { vivo = false; };
  }, [dentro]);

  // nova ficha (aqui ou em outra aba, como o Início): a ficha vem para o topo; o mapa recolhe se ela não veio dele
  useEffect(() => {
    if (app.pedidoExplorar <= visto.current) return undefined;
    visto.current = app.pedidoExplorar;
    setMapaAberto(!!app.explorarDoMapa);
    busca.setQ("");
    const t = setTimeout(() => scroll.current && scroll.current.scrollTo({ y: Math.max(0, posicoes.current.ficha - 8), animated: true }), 60);
    return () => clearTimeout(t);
  }, [app.pedidoExplorar]); // eslint-disable-line react-hooks/exhaustive-deps

  // tocar num estado só navega no mapa: a ficha do estado abre pela busca ou pelos rankings
  const tocaUF = useCallback((sigla) => { if (estados[sigla]) setDentro(sigla); }, [estados]);

  const tocaMun = useCallback((cod) => {
    if (!mun || !mun.dados) return;
    const m = mun.dados[cod];
    if (m) escolhe({ tipo: "municipio", codigo: m.codigo, nome: m.nome, uf: mun.sigla }, true);
  }, [mun, escolhe]);

  const M = METRICAS[metrica];
  const munPronto = mun && mun.paths && mun.sigla === dentro ? mun : null;

  // os 3 maiores da região: a leitura do mapa em texto (e o alvo fácil para estados pequenos)
  const top = useMemo(() => Object.values(estados)
    .filter((u) => u[M.campoUF] != null && (!regiao || u.regiao === regiao))
    .sort((a, b) => b[M.campoUF] - a[M.campoUF]).slice(0, 3), [estados, regiao, M]);

  // municípios ranqueados pela métrica do mapa (a posição é a do estado, mesmo filtrando)
  const ranking = useMemo(() => {
    if (!munPronto) return [];
    const campo = M.campoMun;
    return [...munPronto.lista].sort((a, b) => {
      if (a[campo] == null) return 1;
      if (b[campo] == null) return -1;
      return b[campo] - a[campo] || b.populacao - a.populacao;
    }).map((x, i) => ({ ...x, pos: i + 1, chave: semAcento(x.nome) })); // nome sem acento pronto para o filtro
  }, [munPronto, M]);
  const encontrados = useMemo(() => {
    const termo = semAcento(filtro.trim());
    return termo ? ranking.filter((x) => x.chave.includes(termo)) : ranking;
  }, [ranking, filtro]);
  const mostrados = encontrados.slice(0, limiteMun);

  // faixa da legenda
  let min = "", max = "";
  if (dentro && munPronto) {
    if (metrica === "oportunidade") { min = "0"; max = "100"; } else {
      const vals = munPronto.lista.map((x) => x.inst_por_mil_hab).filter((v) => v != null);
      if (vals.length) { min = M.valorMun(Math.min(...vals)); max = M.valorMun(Math.max(...vals)); }
    }
  } else if (!dentro) {
    const vals = Object.values(estados).map((u) => u[M.campoUF]).filter((v) => v != null);
    if (vals.length) { min = M.valorUF(Math.min(...vals)); max = M.valorUF(Math.max(...vals)); }
  }

  // leitura do mapa: o que está aberto, ou a dica de toque
  let leitura = dentro ? "Toque num município para abrir a ficha." : "Toque num estado para ver os municípios.";
  if (dentro && munPronto && ex.tipo === "municipio" && munPronto.dados[ex.codigo]) {
    const m = munPronto.dados[ex.codigo], v = m[M.campoMun];
    leitura = m.nome + " · " + M.nomeMun + ": " + (v == null ? "sem dado" : M.valorMun(v));
  } else if (!dentro && explorar) {
    const sigla = ex.tipo === "uf" ? ex.codigo : ex.uf;
    const u = estados[sigla];
    if (u && (!regiao || u.regiao === regiao)) {
      const v = u[M.campoUF];
      leitura = u.nome + " · " + M.nome + ": " + (v == null ? "sem dado" : M.valorUF(v)) + ". " + leitura;
    }
  }

  const regiaoNome = (REGIOES.find((x) => x.valor === regiao) || REGIOES[0]).titulo;
  const nomeDentro = dentro && estados[dentro] ? estados[dentro].nome : dentro;
  const r = ficha.r && explorar && ficha.r.tipo === ex.tipo && String(ficha.r.codigo) === String(ex.codigo) ? ficha.r : null;
  const tornaBase = useCallback(() => { if (r) app.escolheLocal(r); }, [app, r]);
  const fechaFicha = useCallback(() => { app.fechaExplorar(); setFicha({ r: null, serie: null, erro: null }); }, [app]);
  const mostraMapa = !explorar || mapaAberto;

  return (
    <Tela refScroll={scroll}>
      <Txt variante="titulo" accessibilityRole="header" style={{ marginTop: 16, marginBottom: 16 }}>Explorar</Txt>
      <CampoBusca valor={busca.q} aoMudar={busca.setQ} aoEnviar={() => busca.itens[0] && escolhe(busca.itens[0])} />
      <Resultados busca={busca} aoEscolher={escolhe} />
      {ficha.erro ? <Aviso tipo="erro">{ficha.erro}</Aviso> : null}

      {/* ---------- Ficha: primeiro, quando há um local aberto ---------- */}
      <View onLayout={(e) => { posicoes.current.ficha = e.nativeEvent.layout.y; }}>
        {explorar && !r && !ficha.erro ? <Carregando texto={"Carregando " + rotulo(explorar) + "…"} /> : null}
        {r ? (
          <Ficha r={r} serie={ficha.serie} metricasML={metricasML} ehBase={escolhido && mesmo(local, r)}
            aoTornarBase={tornaBase} aoFechar={fechaFicha} aoAbrir={escolhe} />
        ) : null}
      </View>

      {/* ---------- Descobrir: recentes e mapa (recolhido abaixo da ficha) ---------- */}
      {explorar ? (
        <View style={{ marginTop: 28, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: 8 }}>
          <Recolhivel titulo="Descobrir no mapa" aberto={mapaAberto} aoAlternar={() => setMapaAberto((a) => !a)} />
        </View>
      ) : null}
      {mostraMapa && !busca.ativa ? (
        <View style={{ marginTop: 12 }}>
          <Recentes recentes={app.recentes} atual={ex} aoEscolher={escolhe} />
        </View>
      ) : null}

      {/* ---------- Mapa ---------- */}
      {mostraMapa ? (
        <View onLayout={(e) => { posicoes.current.mapa = e.nativeEvent.layout.y; }}>
          <Secao
            titulo={dentro ? null : "Estados"}
            style={{ marginTop: explorar ? 12 : 28 }}
          >
            {dentro ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
                <BotaoTexto titulo="‹ Brasil" onPress={() => setDentro(null)} accessibilityLabel="Voltar ao mapa do Brasil" />
                <Txt variante="secao" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>{nomeDentro}</Txt>
              </View>
            ) : null}

            <Segmentado
              opcoes={[
                { valor: "oportunidade", titulo: dentro ? "Nota de oportunidade" : "Potencial (MW)" },
                { valor: "adocao", titulo: "Onde já se vende mais" },
              ]}
              valor={metrica}
              aoMudar={(m) => { setMetrica(m); setLimiteMun(PASSO_MUN); }}
            />

            {!dentro ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                {REGIOES.map((g) => <Chip key={g.titulo} titulo={g.titulo} ativo={regiao === g.valor} onPress={() => setRegiao(g.valor)} />)}
              </View>
            ) : null}

            <View style={{ marginTop: 12 }}>
              {Object.keys(estados).length ? (
                <MapaBrasil
                  estados={estados}
                  metrica={metrica}
                  regiao={regiao}
                  dentro={dentro}
                  municipios={munPronto}
                  marcadoUF={ex.tipo === "uf" ? ex.codigo : ex.uf}
                  marcadoMun={ex.tipo === "municipio" ? ex.codigo : null}
                  aoTocarUF={tocaUF}
                  aoTocarMun={tocaMun}
                />
              ) : <Carregando texto="Carregando o mapa…" />}
              {dentro && mun && !mun.paths && !mun.erro ? <Carregando texto="Carregando municípios…" /> : null}
            </View>

            <Txt variante="fraco" style={{ marginTop: 8, textAlign: "center" }} accessibilityLiveRegion="polite">{leitura}</Txt>

            {min ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
                <Txt variante="legenda">{min}</Txt>
                <View style={{ flex: 1, height: 8, borderRadius: 4, overflow: "hidden", flexDirection: "row" }}>
                  <Rampa metrica={metrica} />
                </View>
                <Txt variante="legenda">{max}</Txt>
              </View>
            ) : null}
            <Txt variante="legenda" style={{ marginTop: 8 }}>{dentro ? M.legendaMun : M.legenda}</Txt>

            {!dentro ? (
              <View style={{ marginTop: 16 }}>
                <Txt variante="rotulo">{M.topo + " · " + regiaoNome}</Txt>
                {top.map((u, i) => (
                  <ItemLista key={u.codigo} posicao={i + 1} nome={u.nome} valor={M.valorUF(u[M.campoUF])}
                    onPress={() => tocaUF(u.codigo)} />
                ))}
              </View>
            ) : (
              <View style={{ marginTop: 16 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                  <Txt variante="forte">{"Municípios de " + nomeDentro}</Txt>
                  {munPronto ? <Txt variante="legenda">{numero(munPronto.lista.length) + " municípios"}</Txt> : null}
                </View>
                {mun && mun.erro ? <Aviso tipo="erro">{mun.erro}</Aviso> : null}
                {munPronto ? (
                  <>
                    <View style={{ marginTop: -8 }}>
                      <Campo rotulo="Filtrar por nome" value={filtro} placeholder="Nome do município"
                        onChangeText={(t) => { setFiltro(t); setLimiteMun(PASSO_MUN); }} autoCorrect={false} />
                    </View>
                    {!encontrados.length ? <Txt variante="fraco" style={{ paddingVertical: 12 }}>Nenhum município com esse nome.</Txt> : null}
                    {mostrados.map((x) => (
                      <ItemLista key={x.codigo} posicao={x.pos} nome={x.nome}
                        valor={x[M.campoMun] == null ? "sem dado" : M.valorMun(x[M.campoMun])}
                        onPress={() => escolhe({ tipo: "municipio", codigo: x.codigo, nome: x.nome, uf: dentro }, true)} />
                    ))}
                    <MaisMenos
                      mais={mostrados.length < encontrados.length}
                      menos={limiteMun > PASSO_MUN && mostrados.length > PASSO_MUN}
                      aoMais={() => setLimiteMun((l) => l + 20)}
                      aoMenos={() => {
                        setLimiteMun(PASSO_MUN);
                        scroll.current && scroll.current.scrollTo({ y: posicoes.current.mapa, animated: true });
                      }}
                    />
                  </>
                ) : null}
              </View>
            )}
          </Secao>
        </View>
      ) : null}
    </Tela>
  );
}

// Faixa de cor da legenda (os mesmos tons do mapa)
function Rampa({ metrica }) {
  const c = useCores();
  const tons = useMemo(() => {
    const tom = rampa(c.track, metrica === "oportunidade" ? c.amber : c.petrol);
    return Array.from({ length: 12 }, (_, i) => tom(i / 11));
  }, [c, metrica]);
  return tons.map((cor, i) => <View key={i} style={{ flex: 1, backgroundColor: cor }} />);
}
