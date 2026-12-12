import { describe, expect, it } from 'vitest';
import type { Map as MapLibreMap, LayerSpecification } from 'maplibre-gl';
import { LayerId, SourceId, addAirportLayers, baseStyle, clusterCountText } from '../map-style';
import { BaseMap, MapLabel } from '../map.constants';

/** Records what addAirportLayers asks of the map. */
function recordingMap() {
  const layers: LayerSpecification[] = [];
  const sources: string[] = [];
  const map = {
    addSource: (id: string) => sources.push(id),
    addLayer: (layer: LayerSpecification) => layers.push(layer),
  } as unknown as MapLibreMap;
  return { map, layers, sources };
}

describe('map style', () => {
  it('needs no glyph server: labels are drawn with local fonts', () => {
    expect(baseStyle(BaseMap.topographic).glyphs).toBeUndefined();
  });

  it('draws the topographic tiles over Natural Earth, which shows through when they fail', () => {
    const ids = baseStyle(BaseMap.topographic).layers.map((layer) => layer.id);
    expect(ids.indexOf(LayerId.topo)).toBeGreaterThan(ids.indexOf('land'));
  });

  it('shows only the street tiles on the street map', () => {
    const layers = baseStyle(BaseMap.street).layers;
    const visibility = (id: string) => layers.find((layer) => layer.id === id)?.layout;
    expect(visibility(LayerId.street)).toEqual({ visibility: 'visible' });
    expect(visibility(LayerId.topo)).toEqual({ visibility: 'none' });
  });

  it('hides the topographic tiles on the simple base map', () => {
    const topo = baseStyle(BaseMap.simple).layers.find((layer) => layer.id === LayerId.topo);
    expect(topo?.layout).toEqual({ visibility: 'none' });
  });

  it('formats cluster counts in the UI language', () => {
    expect(clusterCountText('uk')).toEqual([
      'number-format',
      ['get', 'point_count'],
      { locale: 'uk' },
    ]);
  });

  it('draws clusters, counts, airports, idents and the selection in that order', () => {
    const { map, layers, sources } = recordingMap();
    addAirportLayers(map, 'en');
    expect(sources).toEqual([SourceId.airports, SourceId.selected]);
    expect(layers.map((layer) => layer.id)).toEqual([
      LayerId.clusters,
      LayerId.clusterCounts,
      LayerId.airports,
      LayerId.idents,
      LayerId.selected,
    ]);
  });

  it('shows idents only once clusters have dissolved', () => {
    const { map, layers } = recordingMap();
    addAirportLayers(map, 'en');
    const idents = layers.find((layer) => layer.id === LayerId.idents);
    expect(idents?.minzoom).toBe(MapLabel.identMinZoom);
  });
});
