import { areaTransferIssue, displayTransferIssue, fieldInputConfig, sourceTransferIssue } from './linkTransfers.js';
import { spatialScaleKeys, type KpiPoolConfig } from './types.js';

/** The first outstanding authoring choice, with enough context to find its editor. */
export function linkConfigurationIssue(config: KpiPoolConfig): string | undefined {
  const untyped = config.dataSources.find(table =>
    table.spatialUnit === config.spatialScaleDefinitions.link.name && !table.linkNetwork);
  if (untyped) return `Choose the link network for table “${untyped.name}”.`;
  for (const table of config.dataSources) {
    for (const field of table.fields) {
      for (const source of field.sources ?? []) {
        if (source.type !== 'dataField' || !source.transfer) continue;
        const issue = sourceTransferIssue(fieldInputConfig(config, table, field.id), source);
        if (issue) return `Field “${table.name} / ${field.name}”, source “${source.latex || source.fieldId}”. ${issue}`;
      }
    }
  }
  for (const kpi of config.kpis) {
    for (const source of kpi.sources) {
      if (source.type !== 'dataField' || !source.transfer) continue;
      const issue = sourceTransferIssue(config, source);
      if (!issue) continue;
      const table = config.dataSources.find(entry => entry.id === source.dataSourceId);
      const field = table?.fields.find(entry => entry.id === source.fieldId);
      return `KPI “${kpi.name}”, source “${table?.name} / ${field?.name}”. ${issue}`;
    }
    for (const scale of spatialScaleKeys) {
      const issue = areaTransferIssue(config, kpi, scale);
      if (issue) return `KPI “${kpi.name}”, ${config.spatialScaleDefinitions[scale].name} aggregation. ${issue}`;
    }
    if (kpi.legacyOsmTransferPending && kpi.linkNetwork === 'TDM' && !kpi.displayTransfer) continue;
    const issue = displayTransferIssue(config, kpi);
    if (issue) return `KPI “${kpi.name}”, Spatial Scales. ${issue}`;
  }
}
