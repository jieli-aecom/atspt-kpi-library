import {
  linkNetworks,
  spatialScaleKeys,
  targetZoneTypes,
  type KpiDataFieldSource,
  type KpiMetric,
  type KpiPoolConfig
} from './types';
import { effectiveKpiSources } from './kpiSourceDependencies.js';
import { areaTransferCall, displayTransferCall, l3LayerNames, l3Targets, pointHintDefinitions, sourceTransferCall, supportsAreaTransfer, transferGroups, transferOperators } from './linkTransfers.js';
import { sourceTransferSymbols } from './sourceTransferSymbols.js';
import { sourceTransferDimensions, transferResultDimensions } from './transferGrouping.js';

const unique = (values: string[]) => [...new Set(values)];

function exportBasicLinks(config: KpiPoolConfig, kpi: KpiMetric) {
  return {
    ...(kpi.linkNetwork ? { LinkNetwork: kpi.linkNetwork } : {}),
    ...(kpi.displayTransfer && kpi.linkNetwork !== 'OSM' ? {
      DisplayTransfer: { ...kpi.displayTransfer, resultDimensions: transferResultDimensions(config, kpi.displayTransfer), call: displayTransferCall(config, kpi) }
    } : {})
  };
}

export const buildSystematicJsonExport = (config: KpiPoolConfig, kpis: readonly KpiMetric[]) => {
  const exportCitation = (source: KpiDataFieldSource) => source.transfer ? { ...source, transfer: {
    ...source.transfer, call: sourceTransferCall(config, source), symbols: sourceTransferSymbols(config, source),
    resultDimensions: sourceTransferDimensions(config, source)
  } } : source;
  const dataSourceGroupBySourceId = new Map(config.dataSourceGroups.flatMap((group) =>
    group.itemIds.map((sourceId) => [sourceId, group] as const)
  ));
  return {
    'Domain Definitions': {
      'Global Domains': config.valueEnums,
      'Link Networks': linkNetworks,
      'Transfer Groups': transferGroups,
      'Transfer Operators': transferOperators,
      'L3 Layer Names': l3LayerNames,
      'L3 Targets': l3Targets,
      'Point Matching Fields': pointHintDefinitions,
      'Sub-Region Types': targetZoneTypes,
      'Spatial Scales': spatialScaleKeys.map((id) => ({ id, label: config.spatialScaleDefinitions[id].name, latex: config.spatialScaleDefinitions[id].latex })),
      'Generic Spatial Units': [{ id: 'zone', label: config.spatialScaleDefinitions.zone.name, latex: config.spatialScaleDefinitions.zone.latex }, { id: 'point', label: 'Point', latex: 'Point' }],
      'Performance Areas': config.enums.performanceArea,
      'User Group': config.enums.userGroup,
      'Use Case': config.enums.useCase
    },
    Logic: config.logic,
    Constants: config.variables,
    'Data Sources': config.dataSources.map(table => ({
      ...table,
      fields: table.fields.map(field => field.sources ? {
        ...field, sources: field.sources.map(source => source.type === 'dataField' ? exportCitation(source) : source)
      } : field)
    })),
    'Data Source Groups': config.dataSourceGroups,
    KPIs: kpis.map((kpi) => ({
      ID: kpi.id,
      Number: kpi.displayNumber,
      Name: kpi.name,
      Status: kpi.status,
      Unit: kpi.unit,
      ScenarioType: kpi.scenarioType,
      ScenarioNames: kpi.scenarioNames,
      Note: kpi.note,
      Labels: kpi.noteLabels.map((id) => config.noteLabels.find((label) => label.id === id)?.name ?? id),
      ...exportBasicLinks(config, kpi),
      Source: effectiveKpiSources(kpi).map((source) => {
        if (source.type !== 'dataField') return source;
        const group = dataSourceGroupBySourceId.get(source.dataSourceId);
        return {
          ...exportCitation(source),
          ...(group ? { dataSourceGroupId: group.id, dataSourceGroupName: group.name } : {})
        };
      }),
      Formula: {
        Comment: kpi.description.formulaComment,
        Groups: kpi.description.formulas
      },
      'Spatial Scales': Object.fromEntries(spatialScaleKeys.map(key => {
        const scale = kpi.spatialScales[key];
        if (!scale.areaTransfer) return [key, scale];
        const { areaTransfer, ...equation } = scale;
        if (!supportsAreaTransfer(kpi, key)) return [key, equation];
        return [key, {
          applicable: scale.applicable, isBasicUnit: scale.isBasicUnit,
          areaTransfer: { ...areaTransfer, resultDimensions: transferResultDimensions(config, areaTransfer), call: areaTransferCall(config, kpi, key) }
        }];
      })),
      'Performance Areas': unique([
        ...kpi.performanceArea,
        ...kpi.performanceAreasByUseCase.flatMap((assignment) => assignment.performanceAreas)
      ]),
      'User Group': unique(kpi.userGroupUseCases.map((assignment) => assignment.userGroup)),
      'Use Case': unique(kpi.userGroupUseCases.flatMap((assignment) => assignment.useCases))
    }))
  };
};
