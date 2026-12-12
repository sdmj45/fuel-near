# fuel-near

`couyaya.com/fuel/`：法国附近油价（fr / en / zh-Hans）。纯静态（Vite + TS + Leaflet），Workers 静态资源。
浏览器直接查询 data.economie.gouv.fr，无后端、无定时任务。方案见 hub 的 `docs/fuel-price-plan.md`，跨站规则见 hub `docs/CONVENTIONS.md`。

- `src/stations.ts` 查询与解析；`src/main.ts` 界面；`src/i18n.ts` 文案（只写真实功能）。
- `npm run ci`：lint、格式、类型、测试、构建。
- 默认 noindex；正式开放收录时设 `INDEXABLE=1`。
- `public/names.json`：站名（OSM 匹配），`scripts/build-names.mjs` 生成，`names.yml` 每周刷新。
