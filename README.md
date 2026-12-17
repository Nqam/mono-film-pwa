# MONO — Minimalist Film & Preset Studio (PWA)

Минималистичное мобильное PWA-приложение (iPhone / Android) для цветокоррекции фотографий в духе VSCO на едином WebGL2-движке.

**Открыть приложение:** https://nqam.github.io/mono-film-pwa/

---

## Скриншоты (iPhone)

| Живая сетка фильтров | Свёрнутое превью + Partial Color | Конструктор (Лаб) |
| :---: | :---: | :---: |
| ![Фильтры](docs/screenshots/filters.png) | ![Partial Color](docs/screenshots/filters-collapsed.png) | ![Лаб](docs/screenshots/lab.png) |

| Студия | Пакетное сохранение | Настройки и GitHub PWA |
| :---: | :---: | :---: |
| ![Студия](docs/screenshots/studio.png) | ![Пакет](docs/screenshots/batch.png) | ![Настройки](docs/screenshots/settings.png) |

---

## Возможности

- **91 встроенный фильтр (100% WYSIWYG):**
  - **VSCO-коллекция (34):** `A1–A10`, `M3–M6`, `F2`, `S2–S3`, `P5`, `T1–T2`, `C1–C8`, `G3–G6`, `HB1–HB2`, `E1–E6`, `J1/J5`, `AL1/AL3`, `DOG1`, `LV1`, `V3`.
  - **Открытые плёночные профили (18):** `Portra 160/400/800`, `Kodak Gold 200`, `Ektar 100`, `Kodachrome 25/64`, `Ultramax 400`, `Fuji Pro 400H`, `Velvia 50`, `Provia 100F`, `Classic Chrome`, `Classic Neg`, `Superia 400`, `Astia Soft`, `Agfa Vista/Optima`, `Polaroid SX-70`.
  - **Кино (12):** `CineStill 800T`, `50D` (с халацией), `Teal & Orange`, `Blade 2049`, `Wong Kar-Wai`, `Neo-Noir`, `Nordic Matte`, `Desert Ochre`, `Tokyo Neon`, `Vapor Dusk`, `Bleach Bypass`, `Emerald Cine`.
  - **Ч/Б (10):** `B1`, `B5`, `X1`, `Tri-X 400`, `Ilford HP5+`, `Delta 3200`, `Fuji Acros 100`, `Leica Monochrom`, `Silver Gelatin`, `High-Key White`.
  - **Необычные (17):** `Kodak Aerochrome Infrared`, `LomoChrome Purple`, `LomoChrome Turquoise`, `Cyanotype`, `Daguerreotype`, `Cross-Process`, `Sunset Thermal`, `Rose Quartz`, `Acid Cyber Pop`, `Film Negative` + **7 радужных фильтров Fujifilm Partial Color** (`PC-R`, `PC-O`, `PC-Y`, `PC-G`, `PC-C`, `PC-B`, `PC-V` — оставляют выбранный цвет, переводя остальное фото в Ч/Б).
  - **Импорт `.cube` 3D LUT** прямо в Конструкторе.
- **Живая сетка и сворачиваемое превью:** масштабирование сетки `2× / 3× / 4×` на экранах «Студия», «Фильтры» и «Пакет», а также кнопка сворачивания большого превью для удобного просмотра миниатюр.
- **Конструктор фильтров + Fork:** берите любой встроенный фильтр за основу (`✎`), крутите **Свет**, **Цвет**, **8-канальный HSL**, **Кривые RGB/R/G/B**, **Split Toning**, **Зерно / Халацию / Виньетку / Резкость / Чёткость / Аберрацию** (ползунки защищены от случайного срабатывания при вертикальном скролле на iPhone) и сохраняйте как свой пресет.
- **Кадрирование, инверсия, рамки и текст:** пропорции (`1:1`, `4:5`, `3:4`, `3:2`, `9:16`, `16:9`), поворот `90°`, выравнивание горизонта `±45°`, зеркало H/V, негатив, паспарту и перетаскиваемые текстовые слои с 6 шрифтами.
- **Избранное и пакетный экспорт:** применяйте любимый фильтр сразу к серии фото и сохраняйте в один клик через нативный iOS Share Sheet или в ZIP (`fflate`).
- **Настройки и обновление с GitHub:** темы (`OLED Чёрная`, `Светлая Бумага`, `Авто`), выбор шрифта интерфейса, акцентов, качества превью, бэкап пресетов в JSON и кнопка обновления PWA напрямую с GitHub Pages.

---

## Установка на iPhone
1. Откройте https://nqam.github.io/mono-film-pwa/ в **Safari**.
2. Нажмите **Поделиться** → **На экран «Домой»**.

## Локальная разработка
```bash
npm install
npm run dev
npm test
npm run build
```
