# Databricks notebook source
# MAGIC %md
# MAGIC # dmm_07 - Teste: modelo de oportunidade direto em POTENCIA (kW), comparado ao atual
# MAGIC
# MAGIC Decisao do grupo (19/11): o foco do app passa a ser a potencia a instalar. Hoje (opcao A) o potencial em kW
# MAGIC e derivado do modelo de instalacoes: (esperado - instalado) x kW medio por instalacao da cidade.
# MAGIC Aqui se testa a opcao B: o mesmo IPNE v3 (mesmas variaveis e efeito por UF), mas com a potencia como alvo.
# MAGIC
# MAGIC **Criterios definidos antes do teste. B substitui A somente se:**
# MAGIC 1. R2 em validacao cruzada (5 dobras) >= 0,80;
# MAGIC 2. no top 20 de potencial (municipios acima de 50 mil hab.), no maximo 25% tiverem mais da metade da potencia
# MAGIC    instalada em autoconsumo remoto ou geracao compartilhada (a potencia fica onde esta a usina, nao o cliente);
# MAGIC 3. no teste retrospectivo (modelo refeito com dados ate 2023), a nota de B antecipar o crescimento em kW de
# MAGIC    2024-2025 nos municipios acima de 50 mil hab. pelo menos tao bem quanto a de A (correlacao de postos).
# MAGIC
# MAGIC So le tabelas e devolve as metricas: NAO grava nada.

# COMMAND ----------

import json
import numpy as np
import pandas as pd

CATALOG = "`pi-6`"
CORTE, DEPOIS = 2023, (2024, 2025)
MIN_INST_KW_MEDIO = 20  # mesma regra da API

base = spark.sql(f"SELECT * FROM {CATALOG}.gold.app_municipio_oportunidade").toPandas()
anual = spark.sql(f"""
SELECT cod_municipio_ibge,
       max(CASE WHEN ano <= {CORTE} THEN qtd_acumulada END) AS inst_corte,
       max(CASE WHEN ano <= {CORTE} THEN potencia_kw_acumulada END) AS kw_corte,
       sum(CASE WHEN ano IN {DEPOIS} THEN potencia_kw_nova ELSE 0 END) AS kw_depois
FROM {CATALOG}.gold.app_municipio_serie_anual GROUP BY cod_municipio_ibge
""").toPandas()
remoto = spark.sql(f"""
SELECT l.cod_municipio_ibge,
       sum(CASE WHEN e.dsc_modalidade IN ('Auto consumo remoto', 'Compartilhada') THEN e.potencia_instalada_kw ELSE 0 END)
         / sum(e.potencia_instalada_kw) AS frac_kw_remoto
FROM {CATALOG}.gold.fato_empreendimentos e JOIN {CATALOG}.gold.dim_local l USING (local_id)
JOIN {CATALOG}.gold.dim_fonte_geracao g USING (fonte_id)
WHERE g.sig_tipo_geracao = 'UFV' AND e.potencia_instalada_kw > 0
GROUP BY l.cod_municipio_ibge
""").toPandas()
d = base.merge(anual, on="cod_municipio_ibge", how="left").merge(remoto, on="cod_municipio_ibge", how="left")
for c in ("inst_corte", "kw_corte", "kw_depois", "frac_kw_remoto"):
    d[c] = d[c].fillna(0)

ok = (d["pib_mil_reais"].gt(0) & d["populacao_censo2022"].gt(0) & d["densidade_hab_km2"].gt(0)
      & d["renda_pc_media_reais"].gt(0) & d["qtd_domicilios"].gt(0) & d["irradiacao_kwh_m2_dia"].gt(0)
      & d["pct_apartamento"].notna() & d["sig_uf"].ne("DF"))
m = d[ok].reset_index(drop=True)

# COMMAND ----------

def matriz(m):
    ld = np.log(m["densidade_hab_km2"].to_numpy())
    t = [np.log(m["pib_mil_reais"]), np.log(m["populacao_censo2022"]), ld, ld ** 2, np.log(m["renda_pc_media_reais"]),
         np.log(m["irradiacao_kwh_m2_dia"]), np.log(m["qtd_domicilios"] / m["populacao_censo2022"]), m["pct_apartamento"] / 100]
    uf = pd.get_dummies(m["sig_uf"], drop_first=True, dtype=float).to_numpy()
    return np.column_stack([np.ones(len(m))] + [np.asarray(x, dtype=float) for x in t] + [uf])

X = matriz(m)

def ajusta(y):
    c, *_ = np.linalg.lstsq(X, y, rcond=None)
    return X @ c, y - X @ c

def r2(y, res):
    return 1 - (res ** 2).sum() / ((y - y.mean()) ** 2).sum()

def r2_cv(y, dobras=5, semente=42):
    idx = np.random.default_rng(semente).permutation(len(y))
    sse = 0.0
    for k in range(dobras):
        te = idx[k::dobras]
        tr = np.setdiff1d(idx, te)
        c, *_ = np.linalg.lstsq(X[tr], y[tr], rcond=None)
        sse += ((y[te] - X[te] @ c) ** 2).sum()
    return 1 - sse / ((y - y.mean()) ** 2).sum()

def nota(res):
    return pd.Series(-res).rank(pct=True).mul(100).to_numpy()

def kw_medio(inst, kw):
    """kW medio por instalacao da cidade; com menos de 20 instalacoes, o do estado (regra da API)."""
    uf = pd.DataFrame({"uf": m["sig_uf"], "inst": inst, "kw": kw}).groupby("uf")[["inst", "kw"]].transform("sum")
    medio_uf = (uf["kw"] / uf["inst"].replace(0, np.nan)).to_numpy()
    return np.where(inst >= MIN_INST_KW_MEDIO, kw / np.maximum(inst, 1), medio_uf)

def spearman(a, b):
    return float(pd.Series(a).rank().corr(pd.Series(b).rank()))

# --- situacao atual
inst, kw = m["qtd_instalacoes"].to_numpy(float), m["potencia_kw"].to_numpy(float)
y_inst, y_kw = np.log1p(inst), np.log1p(kw)
prev_a, res_a = ajusta(y_inst)
prev_b, res_b = ajusta(y_kw)
m["pot_A_kw"] = (np.expm1(prev_a) - inst) * kw_medio(inst, kw)
m["pot_B_kw"] = np.expm1(prev_b) - kw
m["nota_A"], m["nota_B"] = nota(res_a), nota(res_b)

grandes = m["populacao"] >= 50_000
def topo(col, n=20):
    t = m[grandes & (m[col] > 0)].sort_values(col, ascending=False).head(n)
    return t

topo_a, topo_b = topo("pot_A_kw"), topo("pot_B_kw")
frac_remoto_topo_b = float((topo_b["frac_kw_remoto"] > 0.5).mean())
frac_remoto_topo_a = float((topo_a["frac_kw_remoto"] > 0.5).mean())

# --- teste retrospectivo em potencia (modelos refeitos com dados ate 2023)
inst23, kw23 = m["inst_corte"].to_numpy(float), m["kw_corte"].to_numpy(float)
_, res_a23 = ajusta(np.log1p(inst23))
_, res_b23 = ajusta(np.log1p(kw23))
cresc_kw = np.log1p(kw23 + m["kw_depois"].to_numpy(float)) - np.log1p(kw23)
g = grandes.to_numpy()
bt = {
    "A_todos": round(spearman(nota(res_a23), cresc_kw), 3),
    "B_todos": round(spearman(nota(res_b23), cresc_kw), 3),
    "A_50mil": round(spearman(nota(res_a23)[g], cresc_kw[g]), 3),
    "B_50mil": round(spearman(nota(res_b23)[g], cresc_kw[g]), 3),
}

r2cv_b = r2_cv(y_kw)
criterios = {
    "1_r2_cv_b_>=_0.80": bool(r2cv_b >= 0.80),
    "2_top20_remoto_<=_25pct": bool(frac_remoto_topo_b <= 0.25),
    "3_backtest_b_>=_a_50mil": bool(bt["B_50mil"] >= bt["A_50mil"]),
}
fmt = lambda t, col: [f"{a} ({b}) {c / 1000:.1f} MW, {r:.0%} remoto" for a, b, c, r in
                      zip(t["nom_municipio"], t["sig_uf"], t[col], t["frac_kw_remoto"])]
resultado = {
    "municipios": int(len(m)),
    "r2_A_instalacoes": round(float(r2(y_inst, res_a)), 3), "r2_cv_A": round(float(r2_cv(y_inst)), 3),
    "r2_B_potencia": round(float(r2(y_kw, res_b)), 3), "r2_cv_B": round(float(r2cv_b), 3),
    "spearman_potencial_A_x_B_50mil": round(spearman(m.loc[grandes, "pot_A_kw"], m.loc[grandes, "pot_B_kw"]), 3),
    "spearman_nota_A_x_B": round(spearman(m["nota_A"], m["nota_B"]), 3),
    "potencial_total_MW_A": round(float(m["pot_A_kw"].clip(lower=0).sum() / 1000)),
    "potencial_total_MW_B": round(float(m["pot_B_kw"].clip(lower=0).sum() / 1000)),
    "top20_frac_remoto_A": round(frac_remoto_topo_a, 2), "top20_frac_remoto_B": round(frac_remoto_topo_b, 2),
    "backtest_spearman_crescimento_kw": bt,
    "criterios_B": criterios, "B_aceita": all(criterios.values()),
    "topo_A": fmt(topo_a.head(10), "pot_A_kw"), "topo_B": fmt(topo_b.head(10), "pot_B_kw"),
}
print(json.dumps(resultado, ensure_ascii=False, indent=1))
dbutils.notebook.exit(json.dumps(resultado, ensure_ascii=False))
