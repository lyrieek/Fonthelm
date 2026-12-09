# Fonthelm

HarfBuzz + DuckDB 字体预览与编辑工作台。上传 `.ttf` / `.otf` 字体文件，浏览字形网格、按 Unicode 区块筛选、单字 SVG 轮廓编辑，并基于 HarfBuzz 渲染文本导出 SVG。

## 技术栈

- 前端：React 19 + Vite + Tailwind CSS + Heroui + Framer Motion
- 后端：Fastify + @fastify/vite
- 数据库：DuckDB (`@duckdb/node-api`)
- 字体解析/导出：opentype.js
- 文本塑形：harfbuzzjs (WASM)

## 项目结构

```
Fonthelm/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── index.html
├── .gitignore
├── README.md
├── data/                  # DuckDB 数据库 + 上传的字体文件 (本地生成，不提交)
├── dist/                  # Vite 构建产物
├── server/                # Fastify 后端
│   ├── index.js           # 应用入口
│   ├── db.js              # DuckDB 初始化与连接
│   ├── fontService.js     # 字体解析、字形查询、修改、导出
│   └── routes/fonts.js    # REST API 路由
└── src/                   # React 前端
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── types/font.ts
    ├── lib/harfbuzz.ts
    ├── lib/svgPath.ts
    └── components/
        ├── GlyphEditorModal.tsx
        ├── RangeExplorer.tsx
        └── TextSvgStudio.tsx
```

## 快速开始

```bash
# 安装依赖
pnpm install

# 开发模式启动
pnpm dev

# 生产构建
pnpm build

# 生产运行
pnpm start

# TypeScript 类型检查
pnpm typecheck
```

默认访问地址：`http://127.0.0.1:3000`

## 主要功能

- **字体上传**：拖拽/选择 `.ttf`、`.otf`、`.woff` 文件导入，自动解析并入库 DuckDB
- **字体切换**：顶部下拉框在已加载的字体之间切换
- **字形网格**：分页浏览字形，支持搜索（字符 / 名称 / 码位）和 Unicode 区块筛选
- **单字编辑**：点击字形打开编辑器，可拖拽锚点、几何变换（平移、缩放、镜像、倾斜）、修改名称 / advance width / LSB，支持撤销重做
- **Unicode 范围查询**：按标准 Unicode 区块或自定义码位范围筛选字形
- **文本 SVG 渲染**：HarfBuzz 塑形，预览并导出 SVG（支持已修改 / 已删除字形）
- **字体导出**：将修改后的字形写回并导出为 `.ttf` / `.otf` 文件

## API

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/fonts` | 列出所有字体 |
| POST | `/api/fonts/upload` | 上传字体文件 |
| POST | `/api/fonts/sample` | 加载系统示例字体 |
| GET | `/api/fonts/:id` | 获取字体详情 |
| GET | `/api/fonts/:id/binary` | 下载原始字体二进制 |
| GET | `/api/fonts/:id/ranges` | 获取 Unicode 范围统计 |
| GET | `/api/fonts/:id/glyphs` | 分页查询字形（支持 search / start / end） |
| GET | `/api/fonts/:id/overrides` | 获取已修改/已删除字形 |
| PATCH | `/api/fonts/:id/glyphs/:glyphIndex` | 更新单字形 |
| DELETE | `/api/fonts/:id/glyphs/:glyphIndex` | 逻辑删除单字形 |
| POST | `/api/fonts/:id/export` | 导出修改后的字体为 `.ttf` / `.otf` |

## 注意事项

- 字体文件和 DuckDB 数据库存储在 `data/` 目录，已加入 `.gitignore`，不会提交到版本控制
- 导出功能基于 opentype.js 重建字体，仅保留字形轮廓、advance width、LSB、名称等字形级修改；复杂的 OpenType 特性表（GSUB/GPOS 等）当前不在导出范围内

## 许可证

私有项目，仅供个人使用。