// Textos explicativos, no mesmo vocabulário do site: potencial a instalar (MW), cidades parecidas, nota de oportunidade.
// Manchete, nível, contexto, argumentos e veredito de cada município vêm prontos da API.
import { numero, potencia, texto } from "./fmt";

export const CIDADES_PARECIDAS =
  "Cidades parecidas: o que o modelo espera para uma cidade com essa renda, PIB, população, domicílios e sol, no mesmo estado.";

export const LEGENDA_NOTA =
  "Quanto maior a nota, menos explorada a cidade em relação a cidades parecidas. Perto de 0, já está bem explorada.";

export const RESSALVA = "Mostra onde procurar clientes. Não garante vendas.";

// Painel do ⓘ ao lado da nota: parágrafos com trechos em negrito ([texto, negrito?])
export const COMO_LER_NOTA = [
  [["A "], ["nota de oportunidade", true], [" (IPNE) compara as instalações solares de hoje com as de "],
    ["cidades parecidas", true], [": mesma renda, PIB, população, domicílios e sol, no mesmo estado."]],
  [["Vai de 0 a 100. "], ["Perto de 100", true], [": muito pouco explorada. "],
    ["Perto de 0", true], [": muito bem explorada."]],
  [[RESSALVA]],
];

export function semelhantes(nome) {
  return "Cidades do Brasil com população, renda, PIB e domicílios mais próximos de " + nome + ". Servem para comparar.";
}

// Quando não há nota (estado ou DF)
export function semNota(r) {
  if (r.tipo === "uf") return "A nota de oportunidade é calculada por cidade. Escolha uma cidade do estado para vê-la.";
  return "Sem nota: ela compara cada cidade com outras do mesmo estado, e o Distrito Federal tem uma só.";
}

// Início sem cidade-base escolhida (mesmo texto do site, app/inicio.html)
export const BOAS_VINDAS = {
  titulo: "Boas-vindas ao SolarData",
  texto: "Veja as cidades perto de você com mais potência solar a instalar e saiba onde procurar clientes. Comece pela cidade de onde você atende.",
  botao: "Escolha sua cidade para começar",
};

// Linha-resumo da base no Início (a mesma do site): "São Carlos · nota 92 · ≈48,9 MW a instalar"
export function resumoBase(r) {
  const partes = [r.nome];
  if (r.tipo === "uf") {
    if (r.espaco && r.espaco.kw > 0) {
      partes.push("≈" + texto(potencia(r.espaco.kw)) + " a instalar em " + numero(r.espaco.municipios) + " cidades");
    }
    return partes.join(" · ");
  }
  const ipne = r.ipne;
  if (!ipne) return partes.concat("sem nota").join(" · ");
  partes.push("nota " + ipne.score);
  partes.push(ipne.em_linha ? "no nível de cidades parecidas"
    : ipne.espaco > 0 && ipne.espaco_kw > 0 ? "≈" + texto(potencia(ipne.espaco_kw)) + " a instalar"
      : "sem potencial a instalar");
  return partes.join(" · ");
}

// Ficha, bloco "Confirmação por Machine Learning" (mesmos rótulos do site, SD.textos.ml)
export const ML = {
  titulo: "Confirmação por Machine Learning",
  explica: "Um segundo modelo (Random Forest, com população, renda, PIB, domicílios, empresas e sol) confere a nota por outro caminho. Quando os dois concordam, a cidade ganha o selo; quando discordam, o app avisa. O número mostrado é sempre o da nota.",
  pelaNota: "Pela nota",
  peloML: (algoritmo) => "Pelo Machine Learning (" + (algoritmo || "Random Forest") + ")",
  aInstalar: "a instalar",
  semModeloUF: "O Machine Learning estima por cidade. Escolha uma cidade do estado para ver a estimativa.",
  semModelo: "Sem estimativa do Machine Learning para esta cidade.",
  poucoConfiavel: "Menos confiável acima de 1 milhão de habitantes: o modelo tende a subestimar as maiores cidades.",
};

// Média das 5.549 sedes municipais com dado no INPE (a mesma do site)
export const IRRADIACAO_MEDIA_BRASIL = 5.04;

// ---------- Rankings ----------

export const MAIS_POTENCIAL =
  "Mais potencial: potência (MW) que falta para a cidade chegar ao nível de cidades parecidas. Favorece as cidades grandes.";

// Glossário (Perfil): [termo, explicação]
export const POTENCIAL_A_INSTALAR = ["Potencial a instalar (MW)",
  ": potência que falta para a cidade chegar ao nível de cidades parecidas = instalações que faltam × potência média por instalação da cidade."];
export const INSTALACOES_QUE_FALTAM = ["Instalações que faltam",
  ": quantas instalações faltam para a cidade chegar ao nível de cidades parecidas."];

export const MENOS_EXPLORADAS =
  "Cidades com a maior nota: poucas instalações para o tamanho, comparadas a cidades parecidas.";

export const ONDE_JA_SE_VENDE =
  "Mostra onde já existem mais instalações hoje: mercado consolidado, com mais concorrência. Não é oportunidade.";

export const COM_RESSALVAS = "Com ressalvas (muitos prédios ou modelos em desacordo)";

export const ESTADOS_POTENCIAL =
  "Soma do potencial a instalar (MW) das cidades do estado. Por domicílio compara estados de tamanhos diferentes (o DF fica de fora).";

// "10/2026" ou "2026-10" -> "out/2026"
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export function mesAno(ref) {
  const s = String(ref || "");
  let m = s.match(/^(\d{1,2})[/-](\d{4})/);
  if (m) return (MESES[Number(m[1]) - 1] || m[1]) + "/" + m[2];
  m = s.match(/^(\d{4})[/-](\d{1,2})/);
  if (m) return (MESES[Number(m[2]) - 1] || m[2]) + "/" + m[1];
  return s;
}

// Rodapé curto das telas (a origem no Databricks fica em Perfil > Sobre os dados)
export function fonteCurta(ref) {
  return "Dados ANEEL de " + mesAno(ref.aneel) + " · IBGE (PIB " + ref.pib + ", pop. " + ref.populacao + ")";
}
