import {
  createFilterParams,
  type DeepPartialFilter,
  type Preset,
  type PresetCategory,
} from '../types/filter';

function p(
  id: string,
  code: string,
  name: string,
  category: PresetCategory,
  accentColor: string,
  description: string,
  params: DeepPartialFilter,
): Preset {
  return {
    id,
    code,
    name,
    category,
    accentColor,
    description,
    params: createFilterParams(params),
  };
}

const MATTE_CURVE = [
  { x: 0, y: 0.06 },
  { x: 0.25, y: 0.26 },
  { x: 0.72, y: 0.76 },
  { x: 1, y: 0.96 },
];

const CRISP_S_CURVE = [
  { x: 0, y: 0.02 },
  { x: 0.24, y: 0.19 },
  { x: 0.76, y: 0.82 },
  { x: 1, y: 0.99 },
];

const FILM_CURVE = [
  { x: 0, y: 0.04 },
  { x: 0.22, y: 0.21 },
  { x: 0.74, y: 0.78 },
  { x: 1, y: 0.95 },
];

export const BUILTIN_PRESETS: Preset[] = [
  p('orig', 'ORIG', 'Оригинал', 'vsco', '#a3a3a3', 'Чистый исходник без цветокоррекции', {}),

  // ================= VSCO-INSPIRED (34) =================
  p('a1', 'A1', 'Analog Soft', 'vsco', '#e5a96b', 'Мягкий тёплый аналог с деликатным выцветанием', {
    exposure: 4, contrast: -6, fade: 14, temperature: 10, saturation: -12, grain: 14,
    curves: { rgb: FILM_CURVE },
  }),
  p('a4', 'A4', 'Analog Warm', 'vsco', '#f59e0b', 'Тёплый плёночный характер для портретов и улицы', {
    exposure: 6, contrast: 8, highlights: -14, shadows: 12, fade: 12, temperature: 18, saturation: -8, skinTone: 8, grain: 16,
    hsl: { orange: { sat: -8, lum: 6 }, blue: { sat: -20, hue: -6 } },
  }),
  p('a6', 'A6', 'Analog Classic', 'vsco', '#fbbf24', 'Культовый минималистичный аналог для архитектуры и лайфстайла', {
    exposure: 8, contrast: 6, highlights: -18, shadows: 16, fade: 14, temperature: 14, tint: 4, saturation: -14, vibrance: 8, grain: 15,
    curves: { rgb: FILM_CURVE },
  }),
  p('a7', 'A7', 'Analog Cool', 'vsco', '#93c5fd', 'Сдержанный прохладный аналог с мягким контрастом', {
    exposure: 4, contrast: 10, fade: 16, temperature: -12, saturation: -18, grain: 16,
    shadowHue: 215, shadowSat: 14,
  }),
  p('a8', 'A8', 'Analog Muted', 'vsco', '#d6d3d1', 'Приглушённые пастельные оттенки и светлые тени', {
    exposure: 8, contrast: -10, shadows: 22, fade: 24, temperature: 8, saturation: -24, grain: 18,
  }),
  p('a9', 'A9', 'Analog Fade', 'vsco', '#fde68a', 'Воздушное выцветание с кремовыми светами', {
    exposure: 10, contrast: -8, highlights: -12, fade: 28, temperature: 12, saturation: -16,
    highlightHue: 45, highlightSat: 18, grain: 14,
  }),
  p('a10', 'A10', 'Analog Gold', 'vsco', '#eab308', 'Золотой час и мягкое свечение', {
    exposure: 6, contrast: 12, fade: 10, temperature: 24, tint: 6, vibrance: 10, grain: 15,
    highlightHue: 42, highlightSat: 22,
  }),
  p('m3', 'M3', 'Moody Soft', 'vsco', '#a8a29e', 'Спокойные землистые тона и тёплые тени', {
    exposure: -6, contrast: 10, highlights: -16, fade: 20, temperature: 12, saturation: -24,
    hsl: { green: { sat: -36, hue: -12 }, blue: { sat: -28 } }, grain: 20,
  }),
  p('m5', 'M5', 'Moody Vintage', 'vsco', '#d97757', 'Классический меланхоличный винтаж для уличной съёмки', {
    exposure: -8, contrast: 14, highlights: -18, shadows: 10, fade: 24, temperature: 20, tint: 6, saturation: -26,
    hsl: { green: { sat: -42, hue: -18 }, yellow: { sat: -22 } },
    shadowHue: 32, shadowSat: 16, grain: 24, vignette: -18,
  }),
  p('m6', 'M6', 'Moody Deep', 'vsco', '#b45309', 'Глубокие тени и тёплое коричневое зерно', {
    exposure: -10, contrast: 18, blacks: -12, fade: 16, temperature: 18, saturation: -20,
    shadowHue: 25, shadowSat: 20, grain: 26, vignette: -22,
  }),
  p('f2', 'F2', 'Mellow Soft', 'vsco', '#86efac', 'Пастельная дымка с лёгким зеленоватым оттенком в тенях', {
    exposure: 6, contrast: -6, fade: 22, temperature: -4, tint: 10, saturation: -16,
    shadowHue: 155, shadowSat: 16, grain: 14,
  }),
  p('s2', 'S2', 'Clean Bright', 'vsco', '#f8fafc', 'Чистый яркий портретный пресет со свежей кожей', {
    exposure: 12, contrast: 6, highlights: -10, shadows: 18, temperature: 6, vibrance: 14, skinTone: 6,
  }),
  p('s3', 'S3', 'Clean Warm', 'vsco', '#fed7aa', 'Солнечный чистый пресет для светлых интерьеров', {
    exposure: 14, contrast: 4, whites: 10, temperature: 14, tint: 4, saturation: -6, vibrance: 12,
  }),
  p('p5', 'P5', 'Instant Cool', 'vsco', '#7dd3fc', 'Мгновенная карточка Polaroid с холодными тенями', {
    exposure: 2, contrast: 14, fade: 22, temperature: -10, saturation: -12,
    shadowHue: 210, shadowSat: 24, highlightHue: 45, highlightSat: 12, grain: 18,
  }),
  p('t1', 'T1', 'Moody Matte', 'vsco', '#94a3b8', 'Сильное матовое выцветание для драматичных сцен', {
    exposure: -6, contrast: 16, fade: 34, saturation: -28, curves: { rgb: MATTE_CURVE }, grain: 22,
  }),
  p('t2', 'T2', 'Fade Crisp', 'vsco', '#cbd5e1', 'Холодный матовый с повышенной чёткостью', {
    exposure: -4, contrast: 20, fade: 28, temperature: -14, clarity: 18, saturation: -20, grain: 18,
  }),
  p('c1', 'C1', 'Chromatic Pop', 'vsco', '#38bdf8', 'Сочный цвет с глубоким небом и контрастом', {
    exposure: 4, contrast: 18, highlights: -10, shadows: 8, temperature: -4, vibrance: 24, saturation: 12,
    curves: { rgb: CRISP_S_CURVE },
  }),
  p('c4', 'C4', 'Vibrant Warm', 'vsco', '#fb923c', 'Насыщенные тёплые краски лета и заката', {
    exposure: 6, contrast: 16, temperature: 16, vibrance: 26, saturation: 14,
    hsl: { orange: { sat: 16 }, blue: { sat: 18, lum: -8 } },
  }),
  p('c6', 'C6', 'Vibrant Cool', 'vsco', '#60a5fa', 'Свежие холодные цвета для моря и гор', {
    exposure: 4, contrast: 18, temperature: -14, vibrance: 22, saturation: 10,
    hsl: { aqua: { sat: 20 }, blue: { sat: 16 } },
  }),
  p('c8', 'C8', 'Vibrant Crisp', 'vsco', '#f43f5e', 'Яркий редакционный контраст и сочный красный', {
    exposure: 2, contrast: 24, clarity: 14, vibrance: 20, saturation: 16,
    hsl: { red: { sat: 20, lum: -4 } },
  }),
  p('g3', 'G3', 'Portrait Peach', 'vsco', '#fda4af', 'Мягкие персиковые скинтоны и деликатный свет', {
    exposure: 8, contrast: 8, highlights: -16, shadows: 14, temperature: 10, tint: 8, skinTone: 12, vibrance: 10,
    hsl: { orange: { lum: 10, sat: -6 }, red: { hue: 8 } },
  }),
  p('g6', 'G6', 'Portrait Glow', 'vsco', '#f9a8d4', 'Портретный глянец с тёплым румянцем', {
    exposure: 10, contrast: 10, highlights: -14, fade: 8, temperature: 12, tint: 6, vibrance: 14, grain: 8,
  }),
  p('hb1', 'HB1', 'Hypebeast Clean', 'vsco', '#3b82f6', 'Уличный стритвир: холодный баланс и чистый белый', {
    exposure: -2, contrast: 24, highlights: -14, temperature: -18, saturation: -14, clarity: 22, sharpen: 16,
    hsl: { blue: { sat: 12, lum: -10 }, yellow: { sat: -24 } },
  }),
  p('hb2', 'HB2', 'Hypebeast Dark', 'vsco', '#1d4ed8', 'Контрастный урбан с глубокими холодными тенями', {
    exposure: -10, contrast: 28, blacks: -14, temperature: -22, saturation: -22, clarity: 26,
    shadowHue: 220, shadowSat: 18, vignette: -20,
  }),
  p('e1', 'E1', 'Essence Warm', 'vsco', '#d97706', 'Тёплая золотистая база без лишнего зерна', {
    exposure: 4, contrast: 12, temperature: 16, saturation: -6, vibrance: 10, fade: 8,
  }),
  p('e4', 'E4', 'Essence Rich', 'vsco', '#b45309', 'Глубокий оттенок кожи и насыщенные тёмные тона', {
    exposure: -2, contrast: 18, shadows: 10, temperature: 14, saturation: 8, clarity: 10,
  }),
  p('e6', 'E6', 'Essence Crisp', 'vsco', '#f59e0b', 'Чёткий контраст и тёплый золотой хайлайт', {
    exposure: 4, contrast: 22, clarity: 16, temperature: 12, highlightHue: 40, highlightSat: 16,
  }),
  p('j1', 'J1', 'Minimal Bright', 'vsco', '#e2e8f0', 'Скандинавский минимализм: светлый и нейтральный', {
    exposure: 12, contrast: -6, shadows: 20, temperature: -6, saturation: -22, fade: 10,
  }),
  p('j5', 'J5', 'Minimal Warm', 'vsco', '#e7e5e4', 'Тёплый минимализм для фуд- и предметной съёмки', {
    exposure: 10, contrast: 4, shadows: 16, temperature: 10, saturation: -18, fade: 12,
  }),
  p('al1', 'AL1', 'Light Airy', 'vsco', '#f1f5f9', 'Лёгкий дневной пресет с открытыми тенями', {
    exposure: 12, contrast: -4, highlights: -16, shadows: 24, temperature: 4, vibrance: 8,
  }),
  p('al3', 'AL3', 'Light Soft', 'vsco', '#bae6fd', 'Прохладная дымка и мягкое небо', {
    exposure: 10, contrast: -2, temperature: -10, fade: 14, saturation: -12,
  }),
  p('dog1', 'DOG1', 'Warm Film', 'vsco', '#fb7185', 'Мягкий тёплый плёночный с розоватым оттенком', {
    exposure: 4, contrast: 10, temperature: 14, tint: 12, fade: 16, grain: 20,
    highlightHue: 350, highlightSat: 14,
  }),
  p('lv1', 'LV1', 'Crisp Travel', 'vsco', '#34d399', 'Сбалансированный тревел-фильтр для пейзажей', {
    exposure: 4, contrast: 16, highlights: -14, shadows: 14, vibrance: 18, clarity: 14,
  }),
  p('v3', 'V3', 'Vintage Slate', 'vsco', '#64748b', 'Серо-голубой винтаж с приглушённым красным', {
    exposure: -4, contrast: 12, fade: 22, temperature: -14, saturation: -26,
    hsl: { red: { sat: -30 }, green: { sat: -35 } }, grain: 22,
  }),

  // ================= OPEN-SOURCE FILM STOCKS (18) =================
  p('kp1', 'KP1', 'Portra 160', 'film', '#f3c69f', 'Kodak Portra 160: нежные пастельные света и натуральная кожа', {
    exposure: 8, contrast: 4, highlights: -18, shadows: 16, fade: 10, temperature: 10, tint: 4, saturation: -8, skinTone: 8, grain: 10,
    curves: { rgb: FILM_CURVE },
  }),
  p('kp4', 'KP4', 'Portra 400', 'film', '#eab07c', 'Kodak Portra 400: золотой стандарт цветной плёнки', {
    exposure: 6, contrast: 10, highlights: -16, shadows: 14, fade: 12, temperature: 14, tint: 6, vibrance: 8, saturation: -4, skinTone: 10, grain: 16,
    hsl: { green: { hue: -10, sat: -14 }, blue: { sat: -10 } },
    curves: { rgb: FILM_CURVE },
  }),
  p('kp8', 'KP8', 'Portra 800', 'film', '#e89b5a', 'Kodak Portra 800: тёплый контраст и выраженное зерно для вечера', {
    exposure: 4, contrast: 16, highlights: -12, fade: 12, temperature: 18, tint: 4, vibrance: 14, grain: 24, grainSize: 45,
    shadowHue: 30, shadowSat: 12,
  }),
  p('kg2', 'KG2', 'Kodak Gold 200', 'film', '#f59e0b', 'Тёплые жёлто-янтарные тона ностальгической летней плёнки', {
    exposure: 4, contrast: 14, temperature: 24, tint: 2, vibrance: 14, saturation: 8,
    hsl: { yellow: { sat: 18, hue: -8 }, blue: { sat: -12 } },
    highlightHue: 45, highlightSat: 20, grain: 20,
  }),
  p('ke1', 'KE1', 'Ektar 100', 'film', '#ef4444', 'Kodak Ektar 100: ультра-сочные цвета и глубокий микроконтраст', {
    exposure: 2, contrast: 22, clarity: 14, vibrance: 26, saturation: 18,
    hsl: { red: { sat: 18 }, blue: { sat: 16, lum: -10 }, green: { sat: 12 } },
    grain: 8,
  }),
  p('kc25', 'KC25', 'Kodachrome 25', 'film', '#dc2626', 'Классический слайд Kodachrome: плотный контраст и богатый красный', {
    exposure: 0, contrast: 26, blacks: -10, temperature: 12, tint: 4, saturation: 10, clarity: 16,
    hsl: { red: { sat: 22, lum: -6 }, yellow: { hue: -10 }, aqua: { hue: 10 } },
    curves: { rgb: CRISP_S_CURVE }, grain: 10,
  }),
  p('kc64', 'KC64', 'Kodachrome 64', 'film', '#b91c1c', 'Репортажный слайд 70-х с глубокими тенями и тёплыми средними', {
    exposure: -2, contrast: 24, fade: 8, temperature: 14, saturation: 6,
    shadowHue: 215, shadowSat: 14, highlightHue: 38, highlightSat: 18, grain: 14,
  }),
  p('ku4', 'KU4', 'Ultramax 400', 'film', '#fbbf24', 'Доступная цветная плёнка с сочным синим и тёплой зеленью', {
    exposure: 2, contrast: 16, temperature: 10, vibrance: 18, saturation: 10,
    hsl: { blue: { sat: 16 }, green: { hue: -14 } }, grain: 24,
  }),
  p('fp4', 'FP4', 'Fuji Pro 400H', 'film', '#6ee7b7', 'Воздушные мятно-зелёные тени и чистые пастельные света', {
    exposure: 10, contrast: 4, highlights: -16, shadows: 18, fade: 14, temperature: -6, tint: 10, saturation: -10,
    shadowHue: 162, shadowSat: 18, hsl: { green: { hue: 12, sat: -10 } }, grain: 14,
  }),
  p('fv50', 'FV50', 'Fuji Velvia 50', 'film', '#ec4899', 'Легендарный пейзажный слайд: экстремальная насыщенность и глубина', {
    exposure: 0, contrast: 26, clarity: 16, vibrance: 32, saturation: 24, tint: 8,
    hsl: { magenta: { sat: 22 }, green: { sat: 18 }, blue: { sat: 20, lum: -12 } },
    grain: 8,
  }),
  p('fpr', 'FPR', 'Fuji Provia 100F', 'film', '#38bdf8', 'Сбалансированный профессиональный слайд с нейтральным белым', {
    exposure: 4, contrast: 16, temperature: -4, vibrance: 16, saturation: 8, clarity: 10, grain: 10,
  }),
  p('fcc', 'FCC', 'Classic Chrome', 'film', '#64748b', 'Документальный профиль Fujifilm: глубокие тени и приглушённые цвета', {
    exposure: -2, contrast: 20, shadows: -6, fade: 12, temperature: -4, saturation: -22,
    hsl: { red: { sat: -18 }, green: { sat: -26, hue: -10 }, blue: { sat: -14, hue: -8 } },
    grain: 14,
  }),
  p('fcn', 'FCN', 'Classic Neg', 'film', '#14b8a6', 'Характерная плёнка Fuji с контрастными тенями и бирюзовым небом', {
    exposure: 0, contrast: 22, fade: 8, temperature: 6, saturation: -12,
    hsl: { aqua: { hue: -14, sat: 16 }, red: { hue: 8, sat: 14 }, green: { sat: -22 } },
    shadowHue: 185, shadowSat: 16, grain: 18,
  }),
  p('fs4', 'FS4', 'Fuji Superia 400', 'film', '#22c55e', 'Уличная плёнка 90-х с прохладным зелёным подтоном в тенях', {
    exposure: 4, contrast: 14, fade: 12, tint: 12, saturation: 4,
    shadowHue: 150, shadowSat: 16, grain: 22,
  }),
  p('fa1', 'FA1', 'Fuji Astia Soft', 'film', '#f9a8d4', 'Деликатная студийная плёнка с мягким переходом светов', {
    exposure: 8, contrast: 2, highlights: -14, shadows: 14, temperature: 4, tint: 6, skinTone: 8, grain: 10,
  }),
  p('ag2', 'AG2', 'Agfa Vista 200', 'film', '#f43f5e', 'Яркие красные акценты и лёгкая ретро-дымка', {
    exposure: 4, contrast: 16, fade: 14, temperature: 8, vibrance: 14,
    hsl: { red: { sat: 24 }, orange: { sat: 12 } }, grain: 20,
  }),
  p('ag4', 'AG4', 'Agfa Optima', 'film', '#fb923c', 'Плотный европейский цвет с тёплым жёлтым подтоном', {
    exposure: 2, contrast: 14, temperature: 16, saturation: 6, fade: 10, grain: 18,
  }),
  p('pl70', 'PL70', 'Polaroid SX-70', 'film', '#fde047', 'Тёплый мгновенный снимок с молочными тенями и виньеткой', {
    exposure: 6, contrast: 6, fade: 28, temperature: 16, tint: 6, saturation: -14,
    shadowHue: 195, shadowSat: 18, highlightHue: 48, highlightSat: 20,
    vignette: -26, grain: 18, chromaticAberration: 16,
  }),

  // ================= CINEMA & MODERN (12) =================
  p('800t', '800T', 'CineStill 800T', 'cinema', '#2dd4bf', 'Ночная вольфрамовая киноплёнка с красной халацией вокруг огней', {
    exposure: -4, contrast: 18, highlights: -12, fade: 10, temperature: -28, tint: -8, vibrance: 14,
    halation: 65, grain: 22,
    hsl: { aqua: { sat: 18 }, blue: { hue: -12, sat: 16 }, red: { sat: 18 } },
  }),
  p('50d', '50D', 'CineStill 50D', 'cinema', '#fbbf24', 'Дневная киноплёнка Kodak Vision3 с мягкой халацией на солнце', {
    exposure: 6, contrast: 12, highlights: -16, shadows: 10, fade: 8, temperature: 12, vibrance: 12,
    halation: 45, grain: 10,
  }),
  p('to', 'T&O', 'Teal & Orange', 'cinema', '#06b6d4', 'Голливудский блокбастер: бирюзовые тени и янтарная кожа', {
    exposure: 0, contrast: 22, clarity: 12,
    shadowHue: 192, shadowSat: 36, highlightHue: 32, highlightSat: 32, splitBalance: -10,
    hsl: { aqua: { sat: 18 }, orange: { sat: 18 } },
  }),
  p('bld', 'BLD', 'Blade 2049', 'cinema', '#f97316', 'Киберпанк-дымка с тёплой охрой и глубоким цианом', {
    exposure: -6, contrast: 20, fade: 18, temperature: 18, saturation: -14,
    shadowHue: 195, shadowSat: 34, highlightHue: 34, highlightSat: 38, grain: 18, vignette: -20,
  }),
  p('wkw', 'WKW', 'Wong Kar-Wai', 'cinema', '#22c55e', 'Неон 90-х: изумрудные тени, янтарные огни и халация', {
    exposure: -6, contrast: 18, fade: 12, tint: 16, saturation: 10,
    shadowHue: 145, shadowSat: 30, highlightHue: 40, highlightSat: 24,
    halation: 50, grain: 26,
  }),
  p('noir', 'NOIR', 'Neo-Noir', 'cinema', '#64748b', 'Тёмный триллер: стальной синий и высокий контраст', {
    exposure: -12, contrast: 28, blacks: -16, temperature: -18, saturation: -42,
    shadowHue: 215, shadowSat: 24, clarity: 22, vignette: -28, grain: 22,
  }),
  p('nord', 'NORD', 'Nordic Matte', 'cinema', '#94a3b8', 'Северная скандинавская палитра для пасмурной погоды', {
    exposure: 2, contrast: 10, fade: 20, temperature: -16, saturation: -30,
    hsl: { green: { sat: -36 }, yellow: { sat: -30 } }, grain: 14,
  }),
  p('dune', 'DUNE', 'Desert Ochre', 'cinema', '#d97706', 'Пустынная охра, выжженное солнце и глубокие тени', {
    exposure: 2, contrast: 20, highlights: -16, temperature: 28, saturation: -16,
    shadowHue: 30, shadowSat: 24, highlightHue: 42, highlightSat: 28, grain: 16,
  }),
  p('tok', 'TOK', 'Tokyo Neon', 'cinema', '#e879f9', 'Ночной мегаполис с акцентом на мадженту и голубой неон', {
    exposure: -4, contrast: 24, temperature: -16, tint: 14, vibrance: 26,
    hsl: { magenta: { sat: 28 }, aqua: { sat: 24 }, blue: { sat: 18 } },
    halation: 40, grain: 16,
  }),
  p('vap', 'VAP', 'Vapor Dusk', 'cinema', '#c084fc', 'Сиренево-фиолетовые сумерки и мягкое свечение', {
    exposure: 0, contrast: 12, fade: 18, tint: 24, temperature: -14,
    shadowHue: 265, shadowSat: 32, highlightHue: 330, highlightSat: 22, grain: 14,
  }),
  p('blch', 'BLCH', 'Bleach Bypass', 'cinema', '#71717a', 'Отбеливание серебра: жёсткий контраст и обесцвеченный цвет', {
    exposure: -4, contrast: 34, clarity: 28, saturation: -52, blacks: -12, grain: 22,
  }),
  p('matx', 'MATX', 'Emerald Cine', 'cinema', '#10b981', 'Изумрудный кино-грейд в духе начала 2000-х', {
    exposure: -4, contrast: 22, tint: 28, temperature: -12, saturation: -18,
    shadowHue: 145, shadowSat: 28, grain: 16,
  }),

  // ================= BLACK & WHITE (10) =================
  p('b1', 'B1', 'Classic Mono', 'bw', '#e5e5e5', 'Чистый универсальный чёрно-белый баланс', {
    bw: 100, contrast: 14, clarity: 8, grain: 10,
  }),
  p('b5', 'B5', 'Deep Contrast', 'bw', '#d4d4d4', 'Глубокий чёрно-белый с выразительным контрастом', {
    bw: 100, exposure: -4, contrast: 32, blacks: -12, highlights: 8, grain: 18,
    curves: { rgb: CRISP_S_CURVE },
  }),
  p('x1', 'X1', 'Soft Fade B&W', 'bw', '#a3a3a3', 'Мягкий матовый монохром с поднятыми чёрными', {
    bw: 100, contrast: 8, fade: 28, grain: 20, curves: { rgb: MATTE_CURVE },
  }),
  p('tx4', 'TX4', 'Kodak Tri-X 400', 'bw', '#f5f5f5', 'Легендарная репортажная ч/б плёнка с грубым серебряным зерном', {
    bw: 100, contrast: 30, clarity: 22, bwMix: [0.35, 0.52, 0.13], grain: 36, grainSize: 55,
  }),
  p('hp5', 'HP5', 'Ilford HP5+', 'bw', '#d4d4d8', 'Широкий динамический диапазон и пластичные полутона', {
    bw: 100, contrast: 14, shadows: 18, highlights: -14, fade: 14, bwMix: [0.28, 0.58, 0.14], grain: 24,
  }),
  p('d32', 'D32', 'Delta 3200', 'bw', '#737373', 'Ночная высокочувствительная плёнка с крупным зерном', {
    bw: 100, exposure: -4, contrast: 24, fade: 16, grain: 54, grainSize: 75, vignette: -20,
  }),
  p('acr', 'ACR', 'Fuji Acros 100', 'bw', '#fafafa', 'Ультра-чистые тона, гладкие градиенты и глубокий чёрный', {
    bw: 100, contrast: 22, blacks: -10, clarity: 14, bwMix: [0.22, 0.64, 0.14], grain: 6,
  }),
  p('lei', 'LEI', 'Leica Monochrom', 'bw', '#e4e4e7', 'Микро-детализация и точная тональная кривая', {
    bw: 100, contrast: 20, clarity: 24, sharpen: 22, bwMix: [0.3, 0.59, 0.11], grain: 4,
  }),
  p('silv', 'SILV', 'Silver Gelatin', 'bw', '#cbd5e1', 'Холодная фотобумага с лёгким серебристо-синим отливом', {
    bw: 100, contrast: 22, shadowHue: 215, shadowSat: 14, fade: 10, grain: 16,
  }),
  p('hik', 'HI-K', 'High-Key White', 'bw', '#ffffff', 'Высокий ключ: светлый, воздушный портретный монохром', {
    bw: 100, exposure: 18, contrast: 8, whites: 16, shadows: 24, fade: 12, grain: 8,
  }),

  // ================= UNUSUAL & EXPERIMENTAL (10) =================
  p('aero', 'AERO', 'Kodak Aerochrome', 'unusual', '#f43f5e', 'Инфракрасная плёнка: зелёная листва становится малиново-красной', {
    contrast: 16,
    colorMatrix: [
      0.15, 1.15, -0.1,
      0.65, 0.15, 0.25,
      -0.1, 0.2, 0.95,
    ],
    saturation: 12, grain: 18,
  }),
  p('lomo', 'LOMO', 'LomoChrome Purple', 'unusual', '#a855f7', 'Экспериментальная плёнка: зелень превращается в фиолетовый', {
    contrast: 14,
    colorMatrix: [
      0.95, 0.32, -0.08,
      0.1, 0.32, 0.58,
      -0.05, 0.58, 0.52,
    ],
    vibrance: 16, grain: 22,
  }),
  p('turq', 'TURQ', 'Lomo Turquoise', 'unusual', '#06b6d4', 'Бирюзово-медный сдвиг спектра LomoChrome Turquoise', {
    contrast: 16,
    colorMatrix: [
      0.15, 0.25, 0.85,
      0.25, 0.85, -0.05,
      0.85, -0.05, 0.2,
    ],
    grain: 20,
  }),
  p('cyan', 'CYAN', 'Cyanotype', 'unusual', '#0284c7', 'Цианотипия XIX века: глубокий берлинский синий и белый', {
    contrast: 20,
    duotone: {
      shadow: [0.03, 0.14, 0.34],
      highlight: [0.92, 0.96, 0.99],
      amount: 1.0,
    },
    grain: 16,
  }),
  p('sepi', 'SEPI', 'Daguerreotype', 'unusual', '#b45309', 'Антикварная сепия с мягкой виньеткой и тёплой бумагой', {
    contrast: 14, fade: 18,
    duotone: {
      shadow: [0.16, 0.10, 0.06],
      highlight: [0.96, 0.89, 0.77],
      amount: 0.95,
    },
    vignette: -30, grain: 24,
  }),
  p('xpro', 'XPRO', 'Cross-Process', 'unusual', '#84cc16', 'Кросс-процесс E-6 в C-41: кислотно-зелёные тени и жёлтые света', {
    contrast: 24, saturation: 18,
    shadowHue: 135, shadowSat: 34, highlightHue: 54, highlightSat: 34,
    curves: {
      r: [{ x: 0, y: 0.04 }, { x: 0.3, y: 0.24 }, { x: 0.75, y: 0.85 }, { x: 1, y: 1 }],
      g: [{ x: 0, y: 0 }, { x: 0.5, y: 0.56 }, { x: 1, y: 0.98 }],
      b: [{ x: 0, y: 0.12 }, { x: 0.5, y: 0.44 }, { x: 1, y: 0.86 }],
    },
    grain: 20,
  }),
  p('therm', 'THERM', 'Sunset Thermal', 'unusual', '#fb7185', 'Стилизованный дуотон: глубокий индиго и горячий коралл', {
    contrast: 24,
    duotone: {
      shadow: [0.14, 0.06, 0.32],
      highlight: [1.0, 0.54, 0.38],
      amount: 1.0,
    },
    grain: 12,
  }),
  p('rose', 'ROSE', 'Rose Quartz', 'unusual', '#f472b6', 'Нежный розово-пудровый монохром для портретов и цветов', {
    contrast: 8, fade: 14,
    duotone: {
      shadow: [0.22, 0.11, 0.16],
      highlight: [0.99, 0.91, 0.94],
      amount: 0.92,
    },
    grain: 12,
  }),
  p('acid', 'ACID', 'Acid Cyber Pop', 'unusual', '#a3e635', 'Сверхъяркий неон, высокий контраст и хроматическая аберрация', {
    contrast: 30, vibrance: 40, saturation: 28, clarity: 24, chromaticAberration: 45, halation: 35,
  }),
  p('neg', 'NEG', 'Film Negative', 'unusual', '#fb923c', 'Прямая инверсия в цветной плёночный негатив', {
    invert: true, contrast: 12, grain: 14,
  }),

  // ================= FUJIFILM PARTIAL COLOR RAINBOW (7) =================
  p('pc-r', 'PC-R', 'Partial Red', 'unusual', '#ef4444', 'Fujifilm Partial Color: Ч/Б снимок с сохранением красного', {
    contrast: 20, clarity: 10, grain: 10,
    partialColor: { hue: 0, range: 24, satBoost: 0.32 },
  }),
  p('pc-o', 'PC-O', 'Partial Orange', 'unusual', '#f97316', 'Fujifilm Partial Color: Ч/Б снимок с сохранением оранжевого', {
    contrast: 18, clarity: 10, grain: 10,
    partialColor: { hue: 28, range: 22, satBoost: 0.30 },
  }),
  p('pc-y', 'PC-Y', 'Partial Yellow', 'unusual', '#eab308', 'Fujifilm Partial Color: Ч/Б снимок с сохранением жёлтого', {
    contrast: 18, clarity: 10, grain: 10,
    partialColor: { hue: 54, range: 22, satBoost: 0.32 },
  }),
  p('pc-g', 'PC-G', 'Partial Green', 'unusual', '#22c55e', 'Fujifilm Partial Color: Ч/Б снимок с сохранением зелёного', {
    contrast: 18, clarity: 10, grain: 10,
    partialColor: { hue: 125, range: 38, satBoost: 0.28 },
  }),
  p('pc-c', 'PC-C', 'Partial Cyan', 'unusual', '#06b6d4', 'Fujifilm Partial Color: Ч/Б снимок с сохранением бирюзового', {
    contrast: 18, clarity: 10, grain: 10,
    partialColor: { hue: 185, range: 26, satBoost: 0.30 },
  }),
  p('pc-b', 'PC-B', 'Partial Blue', 'unusual', '#3b82f6', 'Fujifilm Partial Color: Ч/Б снимок с сохранением синего', {
    contrast: 20, clarity: 10, grain: 10,
    partialColor: { hue: 228, range: 30, satBoost: 0.32 },
  }),
  p('pc-v', 'PC-V', 'Partial Violet', 'unusual', '#a855f7', 'Fujifilm Partial Color: Ч/Б снимок с сохранением фиолетового', {
    contrast: 18, clarity: 10, grain: 10,
    partialColor: { hue: 288, range: 34, satBoost: 0.32 },
  }),
];
