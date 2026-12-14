# Fonthelm

HarfBuzz + DuckDB 字体预览与编辑工作台。支持上传 `.ttf` / `.otf` / `.woff` / `.svg` / `.svgz` 字体文件，浏览字形网格、按 Unicode 区块筛选、交互式编辑单字 SVG 轮廓，支持基于 HarfBuzz 渲染文本导出 SVG 以及多格式字体导出。

![](https://github.com/user-attachments/assets/f5ef9801-7256-4ce4-9674-43116fa2cf8b)

## 技术栈

- **前端**：React 19 + Vite 8 + Tailwind CSS v4 + HeroUI + Framer Motion
- **后端**：Fastify + TypeScript（开发模式使用 `@fastify/vite`，生产模式使用 `@fastify/static`）
- **构建**：Vite 8（Rolldown）前后端一体化打包
- **数据库**：DuckDB (`@duckdb/node-api`)
- **字体解析 / 导出**：`opentype.js` + 自研 SVG 字体转换与 WOFF/ZIP 打包工具
- **文本塑形**：`harfbuzzjs` (WASM)

## 主要功能

- **多格式字体导入**：支持拖拽或选择 `.ttf`、`.otf`、`.woff`、`.svg`、`.svgz` 文件导入，其中 SVG 字体会自动转换为 TTF 并入库 DuckDB；支持一键加载系统示例字体。
- **字体切换与管理**：顶部下拉框在已加载的字体之间快速切换。
- **字形网格与搜索**：分页浏览字形，支持按字符、字形名称或 Unicode 码位搜索。
- **Unicode 范围查询**：按标准 Unicode 区块或自定义码位范围筛选并统计字形。
- **模块化单字编辑器**：
  - **画布视口控制**：支持画布缩放、平移、网格吸附，以及可调网格密度（每 Em 支持 `2 ~ 32` 等分并区分主次网格线）。
  - **轮廓与几何变换**：支持锚点拖拽、缩放、倾斜、平移、镜像等几何变换，并支持撤销 / 重做历史记录。
  - **元数据编辑**：可修改字形名称、Advance Width、LSB 及原始 SVG Path 数据。
- **文本 SVG 渲染**：基于 HarfBuzz 进行文本塑形，实时预览并导出 SVG（自动应用已修改 / 已删除的字形覆盖）。
- **多格式字体导出**：支持配置导出 `.ttf`、`.otf`、`.woff`、`.svg` / `.svgz`，并支持多格式同时打包为 ZIP 下载。

## 项目结构

```text
Fonthelm/
├── package.json
├── tsconfig.json
├── tsconfig.server.json
├── vite.config.ts
├── build.mjs                      # Vite 8 前后端一体化构建脚本
├── index.html
├── LICENSE                        # AGPL-3.0 许可证
├── public/                        # 公共静态资源（图标等）
├── data/                          # DuckDB 数据库与上传字体（本地生成，不提交）
├── dist/                          # 独立可运行构建产物（零 node_modules）
├── server/                        # Fastify 后端 (TypeScript)
│   ├── index.ts                   # 服务入口（区分开发/生产静态托管）
│   ├── db.ts                      # DuckDB 初始化与查询封装
│   ├── fontService.ts             # 字体解析、字形查询、修改与导出协调
│   ├── exportUtils.ts             # WOFF / SVG Font / ZIP 导出工具
│   ├── svgFont.ts                 # SVG 字体解析与 TTF 转换
│   ├── opentype.d.ts              # opentype.js 类型声明
│   └── routes/
│       └── fonts.ts               # REST API 路由
└── src/                           # React 前端
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── types/font.ts
    ├── lib/
    │   ├── harfbuzz.ts
    │   └── svgPath.ts
    ├── hooks/
    │   ├── useCanvasViewport.ts   # 编辑器画布缩放与平移状态
    │   └── useGlyphPathHistory.ts # 字形编辑撤销/重做栈
    └── components/
        ├── ExportFontModal.tsx    # 多格式字体导出弹窗
        ├── GlyphEditorModal.tsx   # 单字编辑器容器
        ├── RangeExplorer.tsx      # Unicode 范围浏览器
        ├── TextSvgStudio.tsx      # HarfBuzz 文本 SVG 预览与导出
        └── glyph-editor/          # 字形编辑器子组件
            ├── GlyphCanvas.tsx
            ├── GlyphCanvasToolbar.tsx
            ├── GlyphMetadataForm.tsx
            └── GlyphTransformPanel.tsx
```

## 快速开始

```bash
# 安装依赖
pnpm install

# 开发模式启动（热更新）
pnpm dev

# 生产构建（输出到 dist/）
pnpm build

# 本地运行构建产物
pnpm start

# 服务端 TypeScript 类型检查
pnpm typecheck
```

默认访问地址：`http://127.0.0.1:3000`（可通过环境变量 `PORT` 与 `HOST` 覆盖）。

## 独立打包与便携部署

`pnpm build`（即 `node build.mjs`）完全基于 Vite 8 原生能力完成前后端打包，无 `esbuild` 依赖：

- 前端打包输出至 `dist/client/`。
- 后端将 `server/` 与所有纯 JS 依赖（Fastify、`opentype.js`、`@duckdb/node-api` 等）打包为单个 `dist/index.mjs`。
- `@duckdb/node-bindings` 的引用被重定向至同级目录的原生文件，不再生成臃肿的 `dist/node_modules/`。

构建完成后的 `dist/` 目录结构：

```text
dist/
├── start.cmd       # Windows 启动脚本（自动切换工作目录到 dist 自身所在路径）
├── index.mjs       # 单文件后端
├── duckdb.node     # DuckDB 原生绑定
├── duckdb.dll      # DuckDB 动态库
└── client/         # 前端静态资源
```

你可以直接将整个 `dist/` 目录复制到任意位置，或压缩分发给其他已安装 Node.js 的电脑，解压后双击 `start.cmd` 即可运行，数据将自动保存在当前目录的 `data/` 文件夹下。

## API 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/fonts` | 列出所有字体 |
| `POST` | `/api/fonts/upload` | 上传字体文件（`.ttf` / `.otf` / `.woff` / `.svg` / `.svgz`） |
| `POST` | `/api/fonts/sample` | 加载系统示例字体 |
| `GET` | `/api/fonts/:id` | 获取字体详情 |
| `GET` | `/api/fonts/:id/binary` | 下载原始字体二进制 |
| `GET` | `/api/fonts/:id/ranges` | 获取 Unicode 范围统计 |
| `GET` | `/api/fonts/:id/glyphs` | 分页查询字形（支持 `search` / `start` / `end` / `includeDeleted`） |
| `GET` | `/api/fonts/:id/overrides` | 获取已修改 / 已删除字形 |
| `PATCH` | `/api/fonts/:id/glyphs/:glyphIndex` | 更新单字形轮廓与度量信息 |
| `DELETE` | `/api/fonts/:id/glyphs/:glyphIndex` | 逻辑删除单字形 |
| `GET` | `/api/fonts/:id/export-options` | 获取字体支持的导出格式选项 |
| `POST` | `/api/fonts/:id/export` | 导出字体（支持指定 `formats` 与 `compressSvgz`，多格式时返回 ZIP） |

## 注意事项

- 字体文件与 DuckDB 数据库默认保存在工作目录下的 `data/` 文件夹，已加入 `.gitignore`，不会提交到版本控制。
- `build.mjs` 会拷贝当前构建平台与架构（`process.platform`-`process.arch`）对应的 DuckDB 原生二进制文件；如需跨平台部署，请在目标平台执行一次 `pnpm build`。
- 字体导出基于 `opentype.js` 重建字形与基础度量信息，复杂的 OpenType 排版特性表（如 `GSUB` / `GPOS`）当前不在导出范围内。

## 许可证

本项目基于 [GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE) 开源。
