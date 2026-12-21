import {
  geoContains,
  geoCentroid,
  geoGraticule10,
  geoMercator,
  geoNaturalEarth1,
  geoPath,
  type GeoProjection,
} from 'd3-geo';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import worldRaw from 'world-atlas/countries-110m.json';

interface CountryProps {
  name: string;
}

type CountryFeature = Feature<Geometry, CountryProps>;

interface WorldTopology extends Topology {
  objects: {
    countries: GeometryCollection<CountryProps>;
  };
}

const world = worldRaw as unknown as WorldTopology;
const countriesFC = feature(
  world as unknown as Topology,
  world.objects.countries as never,
) as unknown as FeatureCollection<Geometry, CountryProps>;

const featureById = new Map<string, CountryFeature>();
for (const f of countriesFC.features) {
  if (f.id !== undefined && f.id !== null) {
    featureById.set(String(f.id), f);
  }
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** 由 ISO numeric id 取得 world-atlas 国家要素 */
export function getCountryFeature(id: string): CountryFeature | undefined {
  return featureById.get(id);
}

/** 由 ISO numeric id 取得 world-atlas 英文名（用于数据核对） */
export function getWorldCountryName(id: string): string | undefined {
  return featureById.get(id)?.properties?.name;
}

export function getWorldFeatures(): CountryFeature[] {
  return countriesFC.features;
}

export interface OutlineOptions {
  width?: number;
  height?: number;
  padding?: number;
}

/**
 * 渲染目标国家轮廓 SVG（不含国名、不含经纬网标注）。
 * 以国家质心经线旋转投影，避免俄罗斯、斐济等跨 180° 经线的国土被拉开。
 */
export function renderCountryOutlineSvg(
  featureOrId: string | CountryFeature,
  options: OutlineOptions = {},
): string {
  const f = typeof featureOrId === 'string' ? getCountryFeature(featureOrId) : featureOrId;
  if (!f) throw new Error(`未找到国家要素: ${String(featureOrId)}`);
  const width = options.width ?? 320;
  const height = options.height ?? 240;
  const padding = options.padding ?? 22;

  const [centerLng] = geoCentroid(f);
  const projection = geoMercator()
    .rotate([-centerLng, 0])
    .fitExtent(
      [
        [padding, padding],
        [width - padding, height - padding],
      ],
      f,
    );
  const pathD = geoPath(projection)(f) ?? '';

  return (
    `<svg class="country-outline" viewBox="0 0 ${width} ${height}" ` +
    `role="img" aria-label="国家轮廓" xmlns="http://www.w3.org/2000/svg">` +
    `<path d="${pathD}" />` +
    `</svg>`
  );
}

export interface WorldMapRender {
  svg: string;
  projection: GeoProjection;
  width: number;
  height: number;
}

/** 渲染世界地图 SVG（含浅色经纬网），每个国家 path 带 data-id 便于答后高亮 */
export function renderWorldMapSvg(width = 800, height = 420): WorldMapRender {
  const projection = geoNaturalEarth1().fitExtent(
    [
      [10, 10],
      [width - 10, height - 10],
    ],
    { type: 'Sphere' },
  );
  const path = geoPath(projection);
  const graticuleD = path(geoGraticule10()) ?? '';
  const countries = countriesFC.features
    .map((f) => {
      const d = path(f) ?? '';
      const idAttr =
        f.id !== undefined && f.id !== null ? ` data-id="${escapeAttr(String(f.id))}"` : '';
      const nameAttr = f.properties?.name
        ? ` data-name="${escapeAttr(f.properties.name)}"`
        : '';
      return `<path class="world-country"${idAttr}${nameAttr} d="${d}" />`;
    })
    .join('');

  const svg =
    `<svg class="world-map" viewBox="0 0 ${width} ${height}" ` +
    `role="img" aria-label="世界地图" preserveAspectRatio="xMidYMid meet" ` +
    `xmlns="http://www.w3.org/2000/svg">` +
    `<rect class="world-ocean" x="0" y="0" width="${width}" height="${height}" />` +
    `<path class="world-graticule" d="${graticuleD}" />` +
    `<g class="world-countries">${countries}</g>` +
    `</svg>`;

  return { svg, projection, width, height };
}

/** 将经纬度投影到地图平面坐标；无效返回 null */
export function projectLngLat(
  projection: GeoProjection,
  lngLat: [number, number],
): [number, number] | null {
  const p = projection(lngLat);
  if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
  return [p[0], p[1]];
}

/** 将地图平面坐标反投影为经纬度，并把经度归一到 [-180,180]、纬度钳制到 [-90,90] */
export function invertLngLat(
  projection: GeoProjection,
  x: number,
  y: number,
): [number, number] | null {
  if (!projection.invert) return null;
  const inv = projection.invert([x, y]);
  if (!inv || !Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return null;
  let [lng, lat] = inv;
  lng = ((((lng + 180) % 360) + 360) % 360) - 180;
  lat = Math.max(-90, Math.min(90, lat));
  return [lng, lat];
}

/** 使用 geoContains 判定经纬度点是否落在目标国家内 */
export function isPointInCountry(countryId: string, lngLat: [number, number]): boolean {
  const f = featureById.get(countryId);
  if (!f) return false;
  try {
    return geoContains(f, lngLat);
  } catch {
    return false;
  }
}

export function formatLngLat(lngLat: [number, number]): string {
  const [lng, lat] = lngLat;
  const lngText = `${Math.abs(lng).toFixed(1)}°${lng >= 0 ? 'E' : 'W'}`;
  const latText = `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}`;
  return `${latText}，${lngText}`;
}
