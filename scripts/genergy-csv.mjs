// Builds a universal CSV of all Genergy products from the live Shopify store.
// Output: out/genergy-produktai.csv (semicolon-separated, UTF-8 with BOM for Excel LT).
import { writeFileSync, mkdirSync } from 'node:fs';

const SITE = 'https://www.servispro.lt';
const get = async (p) => {
  const r = await fetch(SITE + p, { headers: { accept: 'application/json', 'user-agent': 'servispro-feeds/2.0' } });
  if (!r.ok) throw new Error(p + ' ' + r.status);
  return r.json();
};

const all = [];
for (let page = 1; page < 20; page++) {
  const { products } = await get(`/products.json?limit=250&page=${page}`);
  if (!products.length) break;
  all.push(...products);
}
const gen = all.filter((p) => p.vendor === 'Genergy');

const CAT = (tags) => {
  if (tags.includes('saules-sistema')) return 'Saulės sistemos su kaupikliu';
  if (tags.includes('energijos-stotele')) return 'Mobilios energijos stotelės';
  if (tags.includes('saules')) return 'Baterijos ir saulės energija';
  if (tags.includes('inverterinis')) return 'Inverteriniai generatoriai';
  if (tags.includes('dyzelinis')) return 'Dyzeliniai generatoriai';
  return 'Benzininiai generatoriai';
};

const strip = (h) => h.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const spec = (h, label) => {
  const m = h.match(new RegExp(label + '\\s*:\\s*([^<]+)<'));
  return m ? m[1].trim() : '';
};
const kw = (s) => {
  const m = s.match(/([\d\s.,]+)\s*(k?W)/);
  if (!m) return '';
  let n = parseFloat(m[1].replace(/\s/g, '').replace(',', '.'));
  if (m[2] === 'W') n = n / 1000;
  return String(Math.round(n * 100) / 100).replace('.', ',');
};

// Remove Servispro-specific parts so the reseller gets a neutral description.
const clean = (h) => h
  .replace(/<p class="sp-pristatymas">[\s\S]*?<\/p>/g, '')
  .replace(/<h2>Garantija<\/h2>[\s\S]*?(?=<h2>|$)/g, '')
  .replace(/<p>\s*<strong>Montavimas ir prijungimas<\/strong>[\s\S]*?<\/p>/g, '')
  .replace(/<h2>Dokumentai<\/h2>[\s\S]*?(?=<h2>|$)/g, '')
  .replace(/<p>\s*<strong>Modelis:<\/strong>[^<]*(?:<br>[^<]*<strong>[^<]*<\/strong>[^<]*)*<\/p>/g, '')
  .replace(/\n/g, '')
  .trim();

const rows = gen.map((p) => {
  const v = p.variants[0];
  const h = p.body_html || '';
  const price = parseFloat(v.price);
  const ds = (h.match(/href="(https:\/\/drive\.google\.com\/[^"]+)"/) || [])[1] || '';
  const desc = clean(h);
  return {
    'Kodas': v.sku || '',
    'Pavadinimas': p.title,
    'Gamintojas': 'Genergy',
    'Kategorija': CAT(p.tags),
    'Kaina su PVM (EUR)': price.toFixed(2).replace('.', ','),
    'Kaina be PVM (EUR)': (price / 1.21).toFixed(2).replace('.', ','),
    'Nominali galia (kW)': kw(spec(h, 'Nominali galia')),
    'Maksimali galia (kW)': kw(spec(h, 'Maksimali galia')),
    'Įtampa': spec(h, 'Įtampa') || spec(h, 'Išėjimo įtampa'),
    'Kuras': spec(h, 'Kuras'),
    'Svoris (kg)': v.grams ? String(Math.round(v.grams / 100) / 10).replace('.', ',') : '',
    'Trumpas aprašymas': strip(desc.split('<h2>')[0]).slice(0, 400),
    'Aprašymas (HTML)': desc,
    'Nuotraukos': p.images.map((i) => i.src.split('?')[0]).join(' | '),
    'Techninis lapas (PDF)': ds,
  };
}).sort((a, b) => a['Kategorija'].localeCompare(b['Kategorija'], 'lt') || a['Pavadinimas'].localeCompare(b['Pavadinimas'], 'lt'));

const cols = Object.keys(rows[0]);
const esc = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const csv = '﻿' + [cols.map(esc).join(';'), ...rows.map((r) => cols.map((c) => esc(r[c])).join(';'))].join('\r\n') + '\r\n';
mkdirSync('out', { recursive: true });
writeFileSync('out/genergy-produktai.csv', csv);
writeFileSync('out/genergy-produktai.json', JSON.stringify(rows, null, 1));
console.log('rows', rows.length);
