import { describe, expect, it } from 'vitest';
import { COUNTRIES } from '../src/data/countries';
import {
  formatLngLat,
  getCountryFeature,
  getWorldCountryName,
  getWorldFeatures,
  invertLngLat,
  isPointInCountry,
  renderCountryOutlineSvg,
  renderWorldMapSvg,
} from '../src/lib/geo';

describe('geo 工具', () => {
  it('world-atlas 要素可按 id 查询', () => {
    expect(getWorldFeatures().length).toBeGreaterThan(150);
    expect(getWorldCountryName('156')).toBe('China');
    expect(getCountryFeature('392')).toBeDefined();
    expect(getCountryFeature('99999')).toBeUndefined();
  });

  it('geoContains 定位判定准确', () => {
    expect(isPointInCountry('156', [104, 35])).toBe(true); // 中国腹地
    expect(isPointInCountry('392', [138, 36])).toBe(true); // 日本本州
    expect(isPointInCountry('156', [138, 36])).toBe(false);
    expect(isPointInCountry('036', [134, -25])).toBe(true); // 澳大利亚
    expect(isPointInCountry('036', [0, 0])).toBe(false);
    expect(isPointInCountry('99999', [0, 0])).toBe(false);
  });

  it('60 国轮廓 SVG 都能渲染出非空路径且无国名文字', () => {
    for (const c of COUNTRIES) {
      const svg = renderCountryOutlineSvg(c.id);
      expect(svg).toContain('<svg');
      expect(svg).toContain('<path');
      expect(svg).not.toContain('<text');
      expect(svg).not.toContain(c.nameZh);
      const match = /<path d="([^"]+)"/.exec(svg);
      expect(match, `${c.nameZh} 轮廓路径`).not.toBeNull();
      expect(match![1].length).toBeGreaterThan(50);
      expect(match![1]).not.toMatch(/NaN|Infinity/);
    }
  });

  it('世界地图 SVG 含经纬网与国家路径', () => {
    const { svg, projection } = renderWorldMapSvg();
    expect(svg).toContain('world-graticule');
    expect(svg).toContain('data-id="156"');
    expect(svg).toContain('data-id="392"');
    // 反投影示例：地图上任意有效点应可还原为经纬度
    const p = projection([116, 40]);
    expect(p).not.toBeNull();
    const inv = invertLngLat(projection, p![0], p![1]);
    expect(inv).not.toBeNull();
    expect(inv![0]).toBeCloseTo(116, 0);
    expect(inv![1]).toBeCloseTo(40, 0);
  });

  it('formatLngLat 输出可读经纬度', () => {
    expect(formatLngLat([116.4, 39.9])).toBe('39.9°N，116.4°E');
    expect(formatLngLat([-74, -34])).toBe('34.0°S，74.0°W');
  });
});
