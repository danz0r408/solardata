# Databricks notebook source
# MAGIC %md
# MAGIC # dmm_08 - Teste: IPNE em potencia de MICROGERACAO (ate 75 kW), com criterios revisados
# MAGIC
# MAGIC Contexto: o grupo quer o foco do app em potencia. O teste dmm_07 (alvo = kW total) foi reprovado pela revisao
# MAGIC estatistica: a minigeracao (> 75 kW, inclusive usinas remotas, 19% do kW do pais) infla o kW de quem hospeda a
# MAGIC usina e a nota passava a medir "onde estao as usinas grandes". Aqui o alvo e so a microgeracao (ate 75 kW, Lei
# MAGIC 14.300/2022), a potencia que cabe em telhado e terreno de cliente.
# MAGIC
# MAGIC **Opcoes comparadas** (mesmas variaveis do IPNE v3 e efeito por UF; filtro de porte pela populacao do Censo 2022):
# MAGIC - A: modelo atual em instalacoes, convertido para kW de micro pelo kW medio de micro por instalacao da UF;
# MAGIC - C1: alvo ln(1 + kW de microgeracao).
# MAGIC
# MAGIC **Criterios definidos antes do teste. C1 substitui A somente se:**
# MAGIC 1. Ajuste na MESMA escala (ln kW micro), validacao cruzada de 5 dobras: R2_CV(C1) >= R2_CV(A convertido) - 0,01;
# MAGIC 2. Distorcao: |correlacao de postos| entre a nota e a fracao do kW em minigeracao < 0,10, e idem para a fracao
# MAGIC    do kW em autoconsumo remoto/compartilhada;
# MAGIC 3. Teste retrospectivo (refeito com dados ate 2023; crescimento 2024-2025) nas DUAS unidades (instalacoes e kW
# MAGIC    micro), municipios com mais de 50 mil hab. (Censo 2022): C1 nao pode ser pior que A com significancia, isto e,
# MAGIC    o limite superior do IC95 de (C1 - A) por bootstrap (2.000 reamostragens) deve ser >= 0 nas duas unidades.
# MAGIC    Reporta-se tambem a regra ingenua (pouca potencia por domicilio em 2023), sabendo que nenhuma nota prevê bem.
# MAGIC 4. Estabilidade: correlacao de postos entre as notas de C1 e A >= 0,80; as maiores mudancas sao listadas.
# MAGIC
# MAGIC Os valores esperados usam expm1 da previsao em log (perfil tipico, aproximadamente a mediana), como o app ja
# MAGIC descreve; o fator de retransformacao de Duan e reportado, mas os totais NAO sao estimativa de mercado.
# MAGIC Ressalvas do teste retrospectivo: PIB 2023 e Censo 2022 nao existiam no fim de 2023; a data e a de atualizacao
# MAGIC cadastral da ANEEL. So le tabelas e devolve as metricas: NAO grava nada.

# COMMAND ----------

import json
import numpy as np
import pandas as pd

CATALOG = "`pi-6`"
CORTE, DEPOIS = 2023, (2024, 2025)
LIMITE_MICRO_KW = 75
SEMENTE = 42

base = spark.sql(f"SELECT * FROM {CATALOG}.gold.app_municipio_oportunidade").toPandas()
# potencia por municipio separada em micro e mini, remoto, e antes/depois do corte (data de atualizacao cadastral)
pot = spark.sql(f"""
SELECT l.cod_municipio_ibge,
  sum(CASE WHEN e.potencia_instalada_kw <= {LIMITE_MICRO_KW} THEN 1 ELSE 0 END)                         AS inst_micro,
  sum(CASE WHEN e.potencia_instalada_kw <= {LIMITE_MICRO_KW} THEN e.potencia_instalada_kw ELSE 0 END)     AS kw_micro,
  sum(e.potencia_instalada_kw)                                                                          AS kw_total,
  sum(CASE WHEN e.potencia_instalada_kw > {LIMITE_MICRO_KW} THEN e.potencia_instalada_kw ELSE 0 END)      AS kw_mini,
  sum(CASE WHEN e.dsc_modalidade IN ('Auto consumo remoto', 'Compartilhada') THEN e.potencia_instalada_kw ELSE 0 END) AS kw_remoto,
  sum(CASE WHEN t.ano <= {CORTE} THEN 1 ELSE 0 END)                                                     AS inst_corte,
  sum(CASE WHEN t.ano <= {CORTE} AND e.potencia_instalada_kw <= {LIMITE_MICRO_KW} THEN e.potencia_instalada_kw ELSE 0 END) AS kw_micro_corte,
  sum(CASE WHEN t.ano IN {DEPOIS} THEN 1 ELSE 0 END)                                                    AS inst_depois,
  sum(CASE WHEN t.ano IN {DEPOIS} AND e.potencia_instalada_kw <= {LIMITE_MICRO_KW} THEN e.potencia_instalada_kw ELSE 0 END) AS kw_micro_depois,
  sum(CASE WHEN t.ano <= {CORTE} AND e.potencia_instalada_kw <= {LIMITE_MICRO_KW} THEN 1 ELSE 0 END)    AS inst_micro_corte
FROM {CATALOG}.gold.fato_empreendimentos e
JOIN {CATALOG}.gold.dim_local l USING (local_id)
JOIN {CATALOG}.gold.dim_tempo t USING (tempo_id)
JOIN {CATALOG}.gold.dim_fonte_geracao g USING (fonte_id)
WHERE g.sig_tipo_geracao = 'UFV' AND e.potencia_instalada_kw > 0
GROUP BY l.cod_municipio_ibge
""").toPandas()
d = base.merge(pot, on="cod_municipio_ibge", how="left")
for c in pot.columns:
    if c != "cod_municipio_ibge":
        d[c] = d[c].fillna(0).astype(float)
d["frac_mini"] = np.where(d["kw_total"] > 0, d["kw_mini"] / d["kw_total"], 0)
d["frac_remoto"] = np.where(d["kw_total"] > 0, d["kw_remoto"] / d["kw_total"], 0)

ok = (d["pib_mil_reais"].gt(0) & d["populacao_censo2022"].gt(0) & d["densidade_hab_km2"].gt(0)
      & d["renda_pc_media_reais"].gt(0) & d["qtd_domicilios"].gt(0) & d["irradiacao_kwh_m2_dia"].gt(0)
      & d["pct_apartamento"].notna() & d["sig_uf"].ne("DF"))
m = d[ok].reset_index(drop=True)
grandes = (m["populacao_censo2022"] >= 50_000).to_numpy()

# COMMAND ----------

def matriz(m):
    ld = np.log(m["densidade_hab_km2"].to_numpy())
    t = [np.log(m["pib_mil_reais"]), np.log(m["populacao_censo2022"]), ld, ld ** 2, np.log(m["renda_pc_media_reais"]),
         np.log(m["irradiacao_kwh_m2_dia"]), np.log(m["qtd_domicilios"] / m["populacao_censo2022"]), m["pct_apartamento"] / 100]
    uf = pd.get_dummies(m["sig_uf"], drop_first=True, dtype=float).to_numpy()
    return np.column_stack([np.ones(len(m))] + [np.asarray(x, dtype=float) for x in t] + [uf])

X = matriz(m)
FOLDS = np.random.default_rng(SEMENTE).permutation(len(m))

def ajusta(y):
    c, *_ = np.linalg.lstsq(X, y, rcond=None)
    return X @ c

def prev_cv(y):
    """Previsao fora da amostra (5 dobras) para cada municipio."""
    p = np.empty(len(y))
    for k in range(5):
        te = FOLDS[k::5]
        tr = np.setdiff1d(FOLDS, te)
        c, *_ = np.linalg.lstsq(X[tr], y[tr], rcond=None)
        p[te] = X[te] @ c
    return p

def r2(y, p):
    return float(1 - ((y - p) ** 2).sum() / ((y - y.mean()) ** 2).sum())

def nota(y, p):
    return pd.Series(-(y - p)).rank(pct=True).mul(100).to_numpy()

def rho(a, b):
    return float(pd.Series(np.asarray(a)).rank().corr(pd.Series(np.asarray(b)).rank()))

def kw_micro_medio_uf(inst_micro, kw_micro):
    g = pd.DataFrame({"uf": m["sig_uf"], "i": inst_micro, "k": kw_micro}).groupby("uf")[["i", "k"]].transform("sum")
    return (g["k"] / g["i"].replace(0, np.nan)).to_numpy()

# --- criterio 1: mesma escala (ln kW micro), fora da amostra
y_inst = np.log1p(m["qtd_instalacoes"].to_numpy(float))
y_kw = np.log1p(m["kw_micro"].to_numpy(float))
fator = kw_micro_medio_uf(m["inst_micro"].to_numpy(float), m["kw_micro"].to_numpy(float))
pA_cv_kw = np.log1p(np.expm1(prev_cv(y_inst)) * fator)          # A convertido para kW micro
pC_cv = prev_cv(y_kw)
r2cv_A_kw, r2cv_C = r2(y_kw, pA_cv_kw), r2(y_kw, pC_cv)

# --- ajustes completos (para notas e potenciais)
pA, pC = ajusta(y_inst), ajusta(y_kw)
notaA, notaC = nota(y_inst, pA), nota(y_kw, pC)
m["pot_A_kw"] = (np.expm1(pA) - m["qtd_instalacoes"]) * fator
m["pot_C_kw"] = np.expm1(pC) - m["kw_micro"]
duan_C = float(np.mean(np.exp(y_kw - pC)))

# --- criterio 2: distorcao
dist = {"C_mini": rho(notaC, m["frac_mini"]), "C_remoto": rho(notaC, m["frac_remoto"]),
        "A_mini": rho(notaA, m["frac_mini"]), "A_remoto": rho(notaA, m["frac_remoto"])}

# --- criterio 3: retrospectivo nas duas unidades, >50 mil (Censo 2022), bootstrap
inst23, kwm23 = m["inst_corte"].to_numpy(float), m["kw_micro_corte"].to_numpy(float)
notaA23 = nota(np.log1p(inst23), ajusta(np.log1p(inst23)))
notaC23 = nota(np.log1p(kwm23), ajusta(np.log1p(kwm23)))
cresc_inst = np.log1p(inst23 + m["inst_depois"].to_numpy(float)) - np.log1p(inst23)
cresc_kw = np.log1p(kwm23 + m["kw_micro_depois"].to_numpy(float)) - np.log1p(kwm23)
ingenua = -(kwm23 / m["qtd_domicilios"].to_numpy(float))

rng = np.random.default_rng(SEMENTE)
idx_g = np.flatnonzero(grandes)
def boot_dif(nc, na, alvo):
    difs = []
    for _ in range(2000):
        s = rng.choice(idx_g, size=len(idx_g), replace=True)
        difs.append(rho(nc[s], alvo[s]) - rho(na[s], alvo[s]))
    return [round(float(np.percentile(difs, 2.5)), 3), round(float(np.percentile(difs, 97.5)), 3)]

bt = {}
for nome, alvo in (("instalacoes", cresc_inst), ("kw_micro", cresc_kw)):
    bt[nome] = {"A": round(rho(notaA23[grandes], alvo[grandes]), 3), "C1": round(rho(notaC23[grandes], alvo[grandes]), 3),
                "ingenua": round(rho(ingenua[grandes], alvo[grandes]), 3), "IC95_C1_menos_A": boot_dif(notaC23, notaA23, alvo)}

# --- criterio 4: estabilidade e maiores mudancas
estab = rho(notaA, notaC)
m["delta"] = notaC - notaA
g = m[grandes]
fmt_mud = lambda t: [f"{a}/{b}: {x:.0f} -> {y:.0f} ({fm:.0%} mini)" for a, b, x, y, fm in
                     zip(t["nom_municipio"], t["sig_uf"], notaA[t.index], notaC[t.index], t["frac_mini"])]

criterios = {
    "1_mesma_escala": bool(r2cv_C >= r2cv_A_kw - 0.01),
    "2_distorcao": bool(abs(dist["C_mini"]) < 0.10 and abs(dist["C_remoto"]) < 0.10),
    "3_retrospectivo_nao_pior": bool(bt["instalacoes"]["IC95_C1_menos_A"][1] >= 0 and bt["kw_micro"]["IC95_C1_menos_A"][1] >= 0),
    "4_estabilidade": bool(estab >= 0.80),
}
topo = lambda col: [f"{a}/{b} {v / 1000:.1f} MW" for a, b, v in
                    g.sort_values(col, ascending=False).head(10)[["nom_municipio", "sig_uf", col]].itertuples(index=False)]
resultado = {
    "municipios": int(len(m)), "municipios_50mil_censo": int(grandes.sum()),
    "r2_cv_mesma_escala": {"A_convertido": round(r2cv_A_kw, 3), "C1": round(r2cv_C, 3)},
    "r2_proprio": {"A_instalacoes": round(r2(y_inst, pA), 3), "C1_kw_micro": round(r2(y_kw, pC), 3)},
    "distorcao_rho": {k: round(v, 3) for k, v in dist.items()},
    "retrospectivo_50mil": bt,
    "estabilidade_rho_notas": round(estab, 3),
    "duan_C1": round(duan_C, 3),
    "potencial_micro_MW_positivo": {"A": round(float(m["pot_A_kw"].clip(lower=0).sum() / 1000)),
                                     "C1": round(float(m["pot_C_kw"].clip(lower=0).sum() / 1000))},
    "maiores_quedas_50mil": fmt_mud(g.sort_values("delta").head(6)),
    "maiores_altas_50mil": fmt_mud(g.sort_values("delta", ascending=False).head(6)),
    "topo_A": topo("pot_A_kw"), "topo_C1": topo("pot_C_kw"),
    "criterios_C1": criterios, "C1_aceita": all(criterios.values()),
}
print(json.dumps(resultado, ensure_ascii=False, indent=1))
dbutils.notebook.exit(json.dumps(resultado, ensure_ascii=False))
