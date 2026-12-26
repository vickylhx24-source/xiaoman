# 小满维护入口

从仓库根目录开始。先读 AGENTS.md，运行 `git status -sb` 和 `git log -1 --oneline`，确认分支和本地变更。项目是原生 JS 静态 PWA，业务数据在每台设备本地的 IndexedDB 内。修改源码不会直接更新手机上的库存。

## 第八期 A 和 B

- `js/knowledge.js` 的 layouts 是 8 组、35 个常用分类和待分类、其他物品的唯一配置。新增分类时先改这里。当前不引入二级分类。物品只存一级分类，分组由 groupOf 派生。个人设置中的自定义分类可指定分组。
- classifyByName 处理新增物品。legacyClassify 保留老图集规则，resolveCategory 用于读取旧记录。旧母婴和原其他映射到其他物品。未识别的新名称进入待分类。既有位置、数量、批次编号不得改写。
- `js/db.js` 读取物品时映射，库存事务的并发检查也用相同规则。不要在启动时批量覆盖原库。历史事件保留当时的分类。应用内的提醒天数、常用位置、收藏和囤货上限兼容逻辑见 `js/app.js` 的 migrateReminderDays、applyPersonal。
- `js/app.js` 中 categoryOptions、renderItems、renderGallery 分别负责选择、列表、插画搜索。图库分组独立于库存分类。临期、过期等优先提示仍单独呈现。「其他」默认折叠。检查食材推荐、采购入库、批量修改和手动锁定分类。
- `js/spaces.js` 管理完整位置。保留层数和自定义路径。不要将用户截图中出现的库存数量写入模板。
- 图库先查 itemIllustration。新资源 `assets/items/leisure.webp` 为 640×640 的 4×4 图集，按行读取。新增图不要更改历史图标 ID。同步更新 sw.js 的 ASSETS 和缓存版本，以及 index.html 的资源查询版本。第八期使用 v46。

## 文件归档

| 目录 | 内容 |
| --- | --- |
| private/inventory/ | 当前 Excel 和用户回填副本 |
| private/inventory/archive/ | 前一版工作簿和旧生成脚本，仅供追溯 |
| private/art-source/ | 新插画原稿，仅部署 assets 内的压缩版本 |
| scripts/excel/ | 可复用生成器，依赖链接只在本机存在 |
| previews/excel/ | v7、v8 表格预览和检查报告 |
| previews/ | 手机模拟截图和测试日志 |

private、previews、node_modules 都由 Git 忽略。不要对整个项目目录做公开文件托管或打包，尤其不要把库存表、备份和原始截图放进 PWA 资源清单。发布前检查 `git diff --cached --name-only`。

## 重新生成空白库存表

从项目根目录运行以下 PowerShell。脚本使用 Codex 的电子表格运行时。生成器读取本地代码，保留原表日用品清单顺序，自动列出其他非食品。现有同名文件会阻止写入，先确保用户回填文件有独立副本。

```powershell
$runtime = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node"
if (!(Test-Path scripts/excel/node_modules)) {
  New-Item -ItemType Junction -Path scripts/excel/node_modules -Target "$runtime/node_modules"
}
& "$runtime/bin/node.exe" scripts/excel/build.mjs
```

Excel 仅供回填。用户交回表格后，先与最新设备备份核对。按位置表和按物品表不得重复入库。空行不清零，不确定的批次保留待核对。当前应用直接导入使用 JSON，不能直接选择 xlsx。

## 回归与发布

```powershell
node scripts/test-gallery.cjs
node scripts/test-household.cjs
node scripts/test-nutrition.cjs
node scripts/test-share.cjs
node scripts/test-mobile.cjs
git diff --check
git status -sb
```

依赖沿用本机 node_modules/devtools 和 node_modules/browser-tests。真实设备发布由用户推送 main 后进行。
