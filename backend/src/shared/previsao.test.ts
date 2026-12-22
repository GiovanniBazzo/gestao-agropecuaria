import { describe, expect, it } from 'vitest';
import { centroTalhoes, coordenadasPropriedade, diasPrevisao, direcaoVento, truncarCoord, type RespostaMet } from './previsao.ts';

describe('previsão', () => {
  it('coordenadas: da propriedade (4 casas) ou centro dos talhões', () => {
    expect(truncarCoord(-28.262899)).toBe(-28.2628);
    const geo = JSON.stringify({ type: 'Polygon', coordinates: [[[-52, -28], [-52.2, -28], [-52.2, -28.2], [-52, -28.2]]] });
    const c = centroTalhoes([{ geo }])!;
    expect(c.lat).toBeCloseTo(-28.1, 6);
    expect(c.lon).toBeCloseTo(-52.1, 6);
    // formato salvo em Talhões (desenho, KML, KMZ): polígonos em [lat, lon]
    const salvo = JSON.stringify([[[-28, -52], [-28, -52.2], [-28.2, -52.2], [-28.2, -52]]]);
    const d = centroTalhoes([{ geo: salvo }])!;
    expect(d.lat).toBeCloseTo(-28.1, 6);
    expect(d.lon).toBeCloseTo(-52.1, 6);
    // sem mapa: coordenadas informadas no talhão
    expect(centroTalhoes([{ latitude: '-27,5', longitude: '-51.25' }])).toEqual({ lat: -27.5, lon: -51.25 });
    expect(centroTalhoes([{ geo: '' }])).toBeNull();
    expect(coordenadasPropriedade({ latitude: '-28,26289', longitude: '-52.40671' }, [])).toEqual({ lat: -28.2628, lon: -52.4067, origem: 'propriedade' });
    expect(coordenadasPropriedade({}, [{ geo }])?.origem).toBe('talhoes');
    expect(direcaoVento(200)).toBe('S');
  });
  it('soma a chuva do dia sem contar o mesmo período duas vezes', () => {
    const r: RespostaMet = { properties: { meta: { updated_at: '' }, timeseries: [
      { time: '2026-12-21T12:00:00Z', data: { instant: { details: { air_temperature: 20 } }, next_1_hours: { details: { precipitation_amount: 1 } }, next_6_hours: { details: { precipitation_amount: 9, air_temperature_max: 27, air_temperature_min: 19 } } } },
      { time: '2026-12-21T13:00:00Z', data: { instant: { details: { air_temperature: 22 } }, next_1_hours: { details: { precipitation_amount: 2 } } } },
      { time: '2026-12-22T12:00:00Z', data: { instant: { details: { air_temperature: 18 } }, next_6_hours: { details: { precipitation_amount: 4 } } } },
    ] } };
    const d = diasPrevisao(r);
    expect(d[0]).toMatchObject({ data: '2026-12-21', chuva: 3, min: 19, max: 27 });
    expect(d[1].chuva).toBe(4);
  });
});
