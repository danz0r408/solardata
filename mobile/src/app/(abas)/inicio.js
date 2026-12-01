// Início: a base no topo, as 5 cidades com mais potencial a instalar perto dela (sem a própria base),
// uma linha-resumo da base e o atalho para a ficha completa, que fica no Explorar (mesma estrutura do site)
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { api, ignoravel } from "../../lib/api";
import { RAIOS, useApp, useCores, useLocais } from "../../lib/estado";
import { caminho, iniciais, rotulo } from "../../lib/fmt";
import { BOAS_VINDAS, COM_RESSALVAS, fonteCurta, MAIS_POTENCIAL, resumoBase } from "../../lib/textos";
import { FONTE, RAIO, T } from "../../lib/tema";
import { Aviso, Botao, BotaoTexto, Carregando, ListaRanking, Secao, Segmentado, Seta, Tela, Txt } from "../../components/ui";

const OPCOES_RAIO = RAIOS.map((km) => ({ valor: km, titulo: km + " km" }));

// Linha-resumo da base com o atalho para a ficha: "São Carlos · nota 92 · ≈48,9 MW a instalar"
function ResumoBase({ r, aoAbrir }) {
  const c = useCores();
  return (
    <View style={{ marginTop: 16, backgroundColor: c.track, borderRadius: RAIO, paddingHorizontal: 14, paddingVertical: 12, gap: 4 }}>
      <Txt style={{ fontFamily: FONTE.media, fontSize: T.sm }}>{resumoBase(r)}</Txt>
      <Pressable onPress={aoAbrir} accessibilityRole="link" accessibilityHint="Abre a ficha da sua base no Explorar"
        hitSlop={8} style={({ pressed }) => ({ alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 })}>
        <Txt variante="link">Ver ficha completa →</Txt>
      </Pressable>
    </View>
  );
}

// "Oportunidades perto de você": os 5 municípios com mais potencial a instalar (kW) no raio da base,
// sem a própria base (ou no estado, ou no Brasil quando ainda não há base)
function PertoDeVoce({ local, escolhido, raio, aoMudarRaio, aoAbrir, children }) {
  const router = useRouter();
  const porRaio = escolhido && local.tipo === "municipio";
  const sigla = local.tipo === "uf" ? local.uf || local.codigo : null;
  let consulta = "/rankings?tipo=espaco&limite=5";
  if (porRaio) consulta += "&base=" + encodeURIComponent(local.codigo) + "&raio_km=" + raio + "&sem_base=true";
  else if (escolhido && sigla) consulta += "&uf=" + encodeURIComponent(sigla);

  const [estado, setEstado] = useState({ consulta: null, itens: null, erro: null });
  useEffect(() => {
    const controle = new AbortController();
    api(consulta, { signal: controle.signal })
      .then((itens) => setEstado({ consulta, itens, erro: null }))
      .catch((e) => {
        if (ignoravel(e)) return;
        const erro = e.status === 404 ? "Sua base não foi encontrada. Toque no nome no topo para escolher outra."
          : e.status === 422 ? "Sem localização para " + local.nome + ". Escolha outra base ou o estado."
            : e.message;
        setEstado({ consulta, itens: null, erro });
      });
    return () => controle.abort();
  }, [consulta]); // eslint-disable-line react-hooks/exhaustive-deps

  // resposta de outra consulta (troca de base ou de raio): mostra carregando
  const atual = estado.consulta === consulta ? estado : { itens: null, erro: null };
  const subtitulo = porRaio ? "Mais potencial a instalar a até " + raio + " km de " + rotulo(local) + "."
    : escolhido && sigla ? "Cidades do estado com mais potencial a instalar."
      : "Cidades com mais potencial a instalar. Escolha sua cidade para ver as mais perto de você.";
  const titulo = porRaio ? "Oportunidades perto de você" : escolhido && sigla ? "Oportunidades em " + local.nome : "Oportunidades no Brasil";
  const verRanking = { ordem: "espaco", porte: "0", perto: porRaio ? "1" : "0", uf: !porRaio && escolhido && sigla ? sigla : "" };

  return (
    <Secao titulo={titulo} style={{ marginTop: escolhido ? 12 : 32 }}>
      {porRaio ? (
        <View style={{ marginBottom: 12 }} accessibilityLabel="Distância da base">
          <Segmentado opcoes={OPCOES_RAIO} valor={raio} aoMudar={aoMudarRaio} />
        </View>
      ) : null}
      <Txt variante="fraco" accessibilityLiveRegion="polite">{subtitulo}</Txt>

      {atual.erro ? <Aviso tipo="erro">{atual.erro}</Aviso> : null}
      {!atual.itens && !atual.erro ? <Carregando texto="Buscando oportunidades…" /> : null}
      {atual.itens && !atual.itens.length ? (
        <Txt variante="fraco" style={{ paddingVertical: 12 }}>
          {porRaio ? "Nenhuma cidade com potencial a instalar a até " + raio + " km. Tente um raio maior." : "Nenhuma cidade com potencial a instalar aqui."}
        </Txt>
      ) : null}
      {atual.itens && atual.itens.length ? (
        <View style={{ marginTop: 4 }}>
          <ListaRanking itens={atual.itens} criterio="espaco" ressalvas={COM_RESSALVAS}
            aoAbrir={(m) => aoAbrir({ tipo: "municipio", codigo: m.codigo, nome: m.nome, uf: m.uf })} />
          <Txt variante="legenda" style={{ marginTop: 8 }}>{MAIS_POTENCIAL}</Txt>
        </View>
      ) : null}
      {children}
      <BotaoTexto titulo="Ver ranking completo →" accessibilityRole="link"
        onPress={() => router.navigate({ pathname: "/rankings", params: verRanking })} style={{ alignSelf: "flex-start" }} />
    </Secao>
  );
}

export default function Inicio() {
  const router = useRouter();
  const app = useApp();
  const { local, escolhido } = useLocais();
  const c = useCores();
  const [resumo, setResumo] = useState({ r: null, erro: null });

  // resumo da base (uma chamada só: a ficha completa fica no Explorar)
  useEffect(() => {
    if (!escolhido) return undefined; // sem base: boas-vindas, nada a buscar
    const controle = new AbortController();
    setResumo({ r: null, erro: null });
    api(caminho(local), { signal: controle.signal })
      .then((r) => setResumo({ r, erro: null }))
      .catch((e) => {
        if (ignoravel(e)) return;
        setResumo({ r: null, erro: e.status === 404 ? "Sua base não foi encontrada. Toque no nome no topo para escolher outra." : e.message });
      });
    return () => controle.abort();
  }, [escolhido, local.tipo, local.codigo]); // eslint-disable-line react-hooks/exhaustive-deps

  const abreNoExplorar = (l) => { app.escolheExplorar(l); router.navigate("/explorar"); };
  // o resumo na tela é da base atual? (troca de base: some até chegar o novo)
  const r = resumo.r && String(resumo.r.codigo) === String(local.codigo) && resumo.r.tipo === local.tipo ? resumo.r : null;

  const avatar = (
    <Pressable onPress={() => router.navigate("/perfil")} accessibilityRole="button" accessibilityLabel="Perfil"
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.track, alignItems: "center", justifyContent: "center" }}>
      <Txt style={{ fontFamily: FONTE.forte, fontSize: T.sm }}>{iniciais(app.usuario && app.usuario.nome)}</Txt>
    </Pressable>
  );
  const perto = (filhos) => (
    <PertoDeVoce local={local} escolhido={escolhido} raio={app.raio} aoMudarRaio={app.defineRaio} aoAbrir={abreNoExplorar}>
      {filhos}
    </PertoDeVoce>
  );

  // Sem base escolhida: boas-vindas e, abaixo, uma prévia das oportunidades no Brasil
  if (!escolhido) {
    return (
      <Tela cabecalho={
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 20, paddingVertical: 12 }}>
          <Txt variante="titulo" accessibilityRole="header">Início</Txt>
          {avatar}
        </View>
      }>
        <Txt variante="secao" accessibilityRole="header" style={{ marginTop: 16 }}>{BOAS_VINDAS.titulo}</Txt>
        <Txt style={{ color: c.muted, marginTop: 8 }}>{BOAS_VINDAS.texto}</Txt>
        <Botao titulo={BOAS_VINDAS.botao} onPress={() => router.push("/escolher-local")} style={{ marginTop: 24 }} />
        {perto(null)}
      </Tela>
    );
  }

  // Seletor da base: o rótulo "Sua base" e o nome são o título da tela (igual ao site)
  const cabecalho = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20, paddingVertical: 12 }}>
      <Pressable
        onPress={() => router.push("/escolher-local")}
        accessibilityRole="button"
        accessibilityLabel={"Trocar sua base. Atual: " + rotulo(local)}
        style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.6 : 1 })}
      >
        <Txt variante="rotulo">Sua base</Txt>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Txt style={{ fontFamily: FONTE.forte, fontSize: T.xl, letterSpacing: -0.4, flexShrink: 1 }} numberOfLines={1} accessibilityRole="header">
            {local.nome}
            {local.tipo !== "uf" ? <Txt style={{ fontFamily: FONTE.regular, color: c.muted, fontSize: T.md }}>{" " + local.uf}</Txt> : null}
          </Txt>
          <Seta cor={c.petrol} tamanho={18} />
        </View>
      </Pressable>
      {avatar}
    </View>
  );

  return (
    <Tela cabecalho={cabecalho}>
      {perto(
        <>
          {resumo.erro ? <Aviso tipo="erro">{resumo.erro}</Aviso> : null}
          {r ? <ResumoBase r={r} aoAbrir={() => abreNoExplorar(local)} /> : null}
        </>
      )}
      {r ? <Txt variante="legenda" style={{ marginTop: 24 }}>{fonteCurta(r.referencias)}</Txt> : null}
    </Tela>
  );
}
