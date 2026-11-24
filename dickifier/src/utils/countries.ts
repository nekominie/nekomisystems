export interface CountryOption {
  code: string;
  name: string;
  flag: string;
  flagUrl?: string;
}

export const COUNTRIES: CountryOption[] = [
  { code: 'ES', name: 'España', flag: '🇪🇸', flagUrl: 'https://flagcdn.com/24x18/es.png' },
  { code: 'MX', name: 'México', flag: '🇲🇽', flagUrl: 'https://flagcdn.com/24x18/mx.png' },
  { code: 'AR', name: 'Argentina', flag: '🇦🇷', flagUrl: 'https://flagcdn.com/24x18/ar.png' },
  { code: 'CO', name: 'Colombia', flag: '🇨🇴', flagUrl: 'https://flagcdn.com/24x18/co.png' },
  { code: 'CL', name: 'Chile', flag: '🇨🇱', flagUrl: 'https://flagcdn.com/24x18/cl.png' },
  { code: 'PE', name: 'Perú', flag: '🇵🇪', flagUrl: 'https://flagcdn.com/24x18/pe.png' },
  { code: 'US', name: 'Estados Unidos', flag: '🇺🇸', flagUrl: 'https://flagcdn.com/24x18/us.png' },
  { code: 'BR', name: 'Brasil', flag: '🇧🇷', flagUrl: 'https://flagcdn.com/24x18/br.png' },
  { code: 'UY', name: 'Uruguay', flag: '🇺🇾', flagUrl: 'https://flagcdn.com/24x18/uy.png' },
  { code: 'EC', name: 'Ecuador', flag: '🇪🇨', flagUrl: 'https://flagcdn.com/24x18/ec.png' },
  { code: 'VE', name: 'Venezuela', flag: '🇻🇪', flagUrl: 'https://flagcdn.com/24x18/ve.png' },
  { code: 'CR', name: 'Costa Rica', flag: '🇨🇷', flagUrl: 'https://flagcdn.com/24x18/cr.png' },
  { code: 'PA', name: 'Panamá', flag: '🇵🇦', flagUrl: 'https://flagcdn.com/24x18/pa.png' },
  { code: 'DO', name: 'Rep. Dominicana', flag: '🇩🇴', flagUrl: 'https://flagcdn.com/24x18/do.png' },
  { code: 'GT', name: 'Guatemala', flag: '🇬🇹', flagUrl: 'https://flagcdn.com/24x18/gt.png' },
  { code: 'BO', name: 'Bolivia', flag: '🇧🇴', flagUrl: 'https://flagcdn.com/24x18/bo.png' },
  { code: 'PY', name: 'Paraguay', flag: '🇵🇾', flagUrl: 'https://flagcdn.com/24x18/py.png' },
  { code: 'SV', name: 'El Salvador', flag: '🇸🇻', flagUrl: 'https://flagcdn.com/24x18/sv.png' },
  { code: 'HN', name: 'Honduras', flag: '🇭🇳', flagUrl: 'https://flagcdn.com/24x18/hn.png' },
  { code: 'NI', name: 'Nicaragua', flag: '🇳🇮', flagUrl: 'https://flagcdn.com/24x18/ni.png' },
  { code: 'FR', name: 'Francia', flag: '🇫🇷', flagUrl: 'https://flagcdn.com/24x18/fr.png' },
  { code: 'DE', name: 'Alemania', flag: '🇩🇪', flagUrl: 'https://flagcdn.com/24x18/de.png' },
  { code: 'IT', name: 'Italia', flag: '🇮🇹', flagUrl: 'https://flagcdn.com/24x18/it.png' },
  { code: 'GB', name: 'Reino Unido', flag: '🇬🇧', flagUrl: 'https://flagcdn.com/24x18/gb.png' },
  { code: 'PT', name: 'Portugal', flag: '🇵🇹', flagUrl: 'https://flagcdn.com/24x18/pt.png' },
  { code: 'CA', name: 'Canadá', flag: '🇨🇦', flagUrl: 'https://flagcdn.com/24x18/ca.png' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', flagUrl: 'https://flagcdn.com/24x18/au.png' },
  { code: 'JP', name: 'Japón', flag: '🇯🇵', flagUrl: 'https://flagcdn.com/24x18/jp.png' },
  { code: 'KR', name: 'Corea del Sur', flag: '🇰🇷', flagUrl: 'https://flagcdn.com/24x18/kr.png' },
  { code: 'NL', name: 'Países Bajos', flag: '🇳🇱', flagUrl: 'https://flagcdn.com/24x18/nl.png' },
  { code: 'SE', name: 'Suecia', flag: '🇸🇪', flagUrl: 'https://flagcdn.com/24x18/se.png' },
  { code: 'CH', name: 'Suiza', flag: '🇨🇭', flagUrl: 'https://flagcdn.com/24x18/ch.png' },
];

const countryMap = new Map(COUNTRIES.map((c) => [c.code, c]));

export function getCountry(code?: string | null): CountryOption | undefined {
  if (!code) return undefined;
  return countryMap.get(code.toUpperCase());
}

export function getCountryFlag(code?: string | null): string {
  if (!code) return '🌐';
  const c = getCountry(code);
  return c ? c.flag : '🌐';
}

export function getCountryFlagUrl(code?: string | null): string | null {
  if (!code || code.trim().length !== 2) return null;
  return `https://flagcdn.com/24x18/${code.trim().toLowerCase()}.png`;
}

export function getCountryName(code?: string | null): string {
  if (!code) return 'Internacional';
  const c = getCountry(code);
  return c ? c.name : code.toUpperCase();
}
