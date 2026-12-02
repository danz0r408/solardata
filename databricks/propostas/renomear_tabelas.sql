-- Renomeação das tabelas do catálogo pi-6 (02/12/2026)
-- Regra: <fonte ou papel>_<assunto>_<nível de detalhe>[_ano]
--   silver: começa pela fonte (aneel_, ibge_, inpe_)
--   gold: começa pelo papel (dim_/fato_ estrela; kpi_ agregados; app_ lidas pelo app;
--         modelo_ saída de modelo; qualidade_ medição de qualidade)
-- Tabelas antigas de análise que o app não usa vão para o schema `arquivo` (cópia + remoção da gold),
-- sem perder dados. Nada da bronze nem do modelo estrela muda.
-- Depois de rodar: atualizar api/dados.py, os notebooks dmm_0x e o notebook do pipeline com os nomes novos.

-- ===== SILVER =====
ALTER TABLE `pi-6`.silver.empreendimentos_geracao      RENAME TO `pi-6`.silver.aneel_empreendimentos_gd;
ALTER TABLE `pi-6`.silver.estimativa_populacao         RENAME TO `pi-6`.silver.ibge_populacao_estimada_2026;
ALTER TABLE `pi-6`.silver.pib                          RENAME TO `pi-6`.silver.ibge_pib_uf;
ALTER TABLE `pi-6`.silver.populacao_municipio          RENAME TO `pi-6`.silver.ibge_populacao_municipio;
ALTER TABLE `pi-6`.silver.dmm_apartamento_municipio    RENAME TO `pi-6`.silver.ibge_domicilios_apartamento_municipio;
ALTER TABLE `pi-6`.silver.dmm_centroide_municipio      RENAME TO `pi-6`.silver.ibge_centro_municipio;
ALTER TABLE `pi-6`.silver.dmm_densidade_municipio      RENAME TO `pi-6`.silver.ibge_densidade_municipio;
ALTER TABLE `pi-6`.silver.dmm_pib_municipio            RENAME TO `pi-6`.silver.ibge_pib_municipio;
ALTER TABLE `pi-6`.silver.ibge_empresas_2022           RENAME TO `pi-6`.silver.ibge_empresas_municipio_2022;
ALTER TABLE `pi-6`.silver.inpe_correspondencia_ibge    RENAME TO `pi-6`.silver.inpe_municipio_correspondencia;
ALTER TABLE `pi-6`.silver.inpe_solar_consolidado_2017  RENAME TO `pi-6`.silver.inpe_irradiacao_municipio_2017;

-- ===== GOLD (lidas pelo app e modelos) =====
ALTER TABLE `pi-6`.gold.dmm_municipio_resumo        RENAME TO `pi-6`.gold.app_municipio_oportunidade;
ALTER TABLE `pi-6`.gold.dmm_kpi_municipio_anual     RENAME TO `pi-6`.gold.app_municipio_serie_anual;
ALTER TABLE `pi-6`.gold.dmm_ipne_modelo             RENAME TO `pi-6`.gold.modelo_nota_coeficientes;
ALTER TABLE `pi-6`.gold.dmm_ml_potencial_municipio  RENAME TO `pi-6`.gold.modelo_rf_potencia_municipio;
ALTER TABLE `pi-6`.gold.dmm_qualidade_indicadores   RENAME TO `pi-6`.gold.qualidade_iqd_tabelas;

-- ===== ARQUIVO (análises antigas, substituídas; o app não usa) =====
CREATE SCHEMA IF NOT EXISTS `pi-6`.arquivo COMMENT 'Tabelas antigas de análise, substituídas pelas tabelas app_ e modelo_ da gold. Mantidas só para histórico.';
CREATE TABLE `pi-6`.arquivo.analise_regional_uf           DEEP CLONE `pi-6`.gold.dmm_analise_regional;
CREATE TABLE `pi-6`.arquivo.analise_perfil_mercado        DEEP CLONE `pi-6`.gold.dmm_perfil_mercado_solar;
CREATE TABLE `pi-6`.arquivo.analise_potencial_fotovoltaico DEEP CLONE `pi-6`.gold.dmm_potencial_fotovoltaico;
CREATE TABLE `pi-6`.arquivo.analise_potencial_solar       DEEP CLONE `pi-6`.gold.dmm_municipio_potencial_solar;
CREATE TABLE `pi-6`.arquivo.analise_ranking_oportunidades DEEP CLONE `pi-6`.gold.dmm_ranking_oportunidades;
-- só depois de conferir as contagens das cópias:
DROP TABLE `pi-6`.gold.dmm_analise_regional;
DROP TABLE `pi-6`.gold.dmm_perfil_mercado_solar;
DROP TABLE `pi-6`.gold.dmm_potencial_fotovoltaico;
DROP TABLE `pi-6`.gold.dmm_municipio_potencial_solar;
DROP TABLE `pi-6`.gold.dmm_ranking_oportunidades;

-- ===== REVERSÃO =====
-- Cada ALTER acima se desfaz com o RENAME inverso. As tabelas arquivadas voltam com
-- CREATE TABLE `pi-6`.gold.<nome_antigo> DEEP CLONE `pi-6`.arquivo.<nome_novo>;
