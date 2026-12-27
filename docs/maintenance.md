# 小满维护入口

## v58 · 第十期 B

- 物品页展开「我的空间」可切换按批次或按同名种类计数。图上查找保留完整路径，柜体和冰箱分层按路径前缀匹配，包含盒内物品。复用原图，无新增图片。
- 选位置后展开「位置管理」可收藏、记录整理、查看容器。收藏存在 personal.spacePins。整理和盘点使用 events 中 type 为 space 的记录，盘点修正与记录同事务，撤销同步撤回。旧数据不补造日期。
- 「空间统计与待整理」内按房间查看未登记位置，整理与盘点记录显示最近 20 次。运行 scripts/test-mobile.cjs 检查嵌套容器、收藏持久化、地图计数、高亮和无差异盘点。

## v56 · 第十期 A、E 和 F

- 新增或复制物品可「保存并继续」，沿用分类、完整路径和容器。编辑原批次只显示普通保存。复制、回收站、最近变动、批量修改、紧凑和插画模式沿用已有功能。
- Excel 仍使用 v53 十表结构。相同批次编号、名称和单位的在库记录可逐行确认更新，默认不勾选。空值保留，编号重复、受保护的容器关联、借还和配件变更须在应用核对。导入前留一份独立的 excel 恢复点，恢复会回退全部业务表。
- 快照保留三个日期及 excel、undo 专用点。新快照逐表记数，旧快照仅有物品计数。恢复前和恢复事务内检查编号、数量和图片引用。空间明细按数据内容估算，缓存只统计有长度的响应。
- 底部导航切回时恢复本次会话滚动位置。收藏列表每批 24 道，更改筛选重置分页。运行 scripts/test-mobile.cjs 检查滚动、翻页、连续录入和 Excel 更新。另运行 test-media.cjs、test-stockbook.cjs 验证损坏快照拦截与空白字段保留。

## v54 · 菜谱录入

首页收藏和菜谱页新增共用图文入口。单图、多图、纯文字和图文都可无链接保存。无标题时以日期命名并标为待整理，空白提交进入手写编辑。截图识别由用户主动触发。分享链接仍支持批量收藏。运行 `node scripts/test-mobile.cjs` 核对无链接保存和回读，运行 `node scripts/test-share.cjs` 核对分享解析。

## v53 · 2026-12-27

- 当前带图空表在 `private/inventory/outputs/v53/小满全品类库存清单-YYYY-MM-DD.xlsx`。旧表留在上级目录。运行 `scripts/excel/build.mjs` 时同日同目录已有文件会停止，避免覆盖回填内容。
- `js/stockbook.js` 的 headers 和 extensions 同时供 App 和制表脚本使用。两张主表任选一张填，S 列为批次编号，扩展表按编号关联。会员信息填一处即可。借还可有多行历史，每批仅允许一条未归还。已存在批次只核对，不覆盖。手机导出保留图库编号和名称，电脑模板提供缩略图。凭证原图及完整恢复用 JSON。
- IndexedDB v5 在升级事务中迁移旧数据和快照。media 存原图，thumbs 缓存长边不超过 144 px 的列表图。快照共用 media，保留最近三个日期及撤销点。淘汰旧日期后扫描所有引用再回收。不能单独删除 media 或只复制 snapshots 当作备份。完整数据读取仍会还原原图字符串。
- 回归命令为 `node scripts/test-media.cjs`、`node scripts/test-stockbook.cjs 工作簿路径` 和 `node scripts/test-mobile.cjs`。发布后旧版标签请关闭，首次升级前建议先导出 JSON。

从仓库根目录开始。先读 AGENTS.md，运行 `git status -sb` 和 `git log -1 --oneline`，确认分支和本地变更。项目是原生 JS 静态 PWA，业务数据在每台设备本地的 IndexedDB 内。修改源码不会直接更新手机上的库存。

## 第八期 A 和 B

- `js/knowledge.js` 的 layouts 是 8 组、35 个常用分类和待分类、其他物品的唯一配置。新增分类时先改这里。当前不引入二级分类。物品只存一级分类，分组由 groupOf 派生。个人设置中的自定义分类可指定分组。
- classifyByName 处理新增物品。legacyClassify 保留老图集规则，resolveCategory 用于读取旧记录。旧母婴和原其他映射到其他物品。未识别的新名称进入待分类。既有位置、数量、批次编号不得改写。
- `js/db.js` 读取物品时映射，库存事务的并发检查也用相同规则。不要在启动时批量覆盖原库。历史事件保留当时的分类。应用内的提醒天数、常用位置、收藏和囤货上限兼容逻辑见 `js/app.js` 的 migrateReminderDays、applyPersonal。
- `js/app.js` 中 categoryOptions、renderItems、renderGallery 分别负责选择、列表、插画搜索。图库分组独立于库存分类。临期、过期等优先提示仍单独呈现。「其他」默认折叠。检查食材推荐、采购入库、批量修改和手动锁定分类。
- `js/spaces.js` 管理完整位置。保留层数和自定义路径。不要将用户截图中出现的库存数量写入模板。
- 图库先查 itemIllustration。新资源 `assets/items/leisure.webp` 为 640×640 的 4×4 图集，按行读取。新增图不要更改历史图标 ID。同步更新 sw.js 的 ASSETS 和缓存版本，以及 index.html 的资源查询版本。2026-12-27 第八期 C 使用 v47。

## 2026-12-27 · 第八期 C

- 物品类型由 `KB.typeOf` 推断，`itemType` 留空表示自动，手动值优先。六种类型的附加字段在 `attributes` 中，既有保修、借用、到期日等字段继续沿用。此处没有二级分类。
- 每个关联容器单独建一条数量为 1 的库存记录。子项的 `containerId` 存父项 ID，`location` 始终为完整路径。只有显式选择容器才关联。容器本身的位置不重复拼接自己的名称。按房间层格查找时用 `Spaces.matches`。
- 编辑、改名、移动、批量操作走 `DB.commit`，事务内用 `KB.cascade` 解析多层路径和检查循环。禁止将装有物品的容器删除或改成普通物品。对已用完的批次保留末次位置。回归用例见 scripts/test-household.cjs。
- Excel 文件保存到 `private/inventory/小满全品类库存清单-YYYY-MM-DD.xlsx`。表内编号属于本版图库，请按表内对照和名称匹配。正式导入先匹配或创建容器，再解析子项，不能直接把容器名当数据库 ID。

## 2026-12-27 · 第八期 D · 家庭资产与采购

- 应用缓存版本 v48。首页「库存统计与待购清单」或「我的」中的「打开统计」可进入统计页。数据来自本机库存、变动记录和浪费明细。无新增图片及网络请求。
- `js/app.js` 的 assetReport 按库存原始批次 ID 合并，库存原值取在库数量乘单件价格。月度采购使用原购数量或首次入库数量，缺购买日期、单价或原始数量时不计入采购额。待购入库默认使用当天日期。价格以元录入，计算时转换为分。
- `js/db.js` 在首次入库、采购字段更正时把 purchase 存入库存事件。拆分移动沿用 rootId，盘点、消耗、移动不新增采购。删除或丢弃物品不会删除已经记录的采购支出。历史版本没有保留的字段无法还原。新丢弃记录用 expiredAtDiscard 和 priceMissing 标明当时状态。
- 历史对比限同名同单位，不能推定相同规格。闲置资产只计明确标为闲置的物品。90 天未更新的非消耗品单列待核对。库存工作簿不随版本号重建。

## 文件归档

| 目录 | 内容 |
| --- | --- |
| private/inventory/ | 当前 Excel 和用户回填副本 |
| private/art-source/ | 新插画原稿，仅部署 assets 内的压缩版本 |
| scripts/excel/ | 可复用生成器，依赖链接只在本机存在 |
| previews/excel/ | 生成库存模板时按需创建的预览和检查报告 |
| previews/ | 手机模拟截图和测试日志，验收后可清理。旧版 PNG 原图可从 Git 提交 e0d021c 的父版本中查找 |

private、previews、node_modules 都由 Git 忽略。不要对整个项目目录做公开文件托管或打包，尤其不要把库存表、备份和原始截图放进 PWA 资源清单。发布前检查 `git diff --cached --name-only`。

## 重新生成空白库存表

从项目根目录运行以下 PowerShell。脚本使用 Codex 的电子表格运行时。生成器读取本地图库，以电脑本地日期命名。第二张表统一列出所有食品和非食品，图库对照表用 scripts/excel/gallery.mjs 和本地 Chrome 复用图集生成缩略图。现有同名文件会阻止写入，先确保用户回填文件有独立副本。

```powershell
$runtime = "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node"
if (!(Test-Path scripts/excel/node_modules)) {
  New-Item -ItemType Junction -Path scripts/excel/node_modules -Target "$runtime/node_modules"
}
& "$runtime/bin/node.exe" scripts/excel/build.mjs
```

第八期工作簿可在第九期的「我的 → Excel 库存清单」预览。真实库存以用户设备为准，先核对最新设备备份，避免两表重复入库。空行不清零。

## 2026-12-27 · 第八期 E · 库存快捷操作与恢复

- 缓存 v49。物品页「最近变动与收藏」默认收起，按在库批次的更新时间列出 6 个名称和 4 个完整位置。长按卡片信息 550 毫秒或点击插画打开详情。「我的」可改首选操作，保存在 personal.primaryAct。
- 可选品牌保存在 items.brand，候选取自已有库存，支持搜索。沿用现有图库，列表缩略图延迟加载。
- settings.stockTrash 保留最近 20 组物品删除和丢弃，十秒撤销和回收站共用 finishTrash。恢复采用新增事务，原编号冲突或关联容器缺失时保留回收记录。恢复丢弃同时撤销对应浪费事件。手动导出的 JSON 不含回收站，本机历史快照可能保留旧记录。
- 「我的」检查 JSON 时只读，复用导入校验，额外要求五张数据表齐全和容器路径一致。不能证明备份与设备上的库存相同。旧版不完整文件仍可按原合并规则导入。

## 2026-12-27 · 第九期 A 和 B · 库存清单与空间

- 缓存 v50。前端在 js/stockbook.js 读取小满 xlsx 的前两张具名表，按表头取值。只在导入导出时加载本地 js/fflate.js（npm fflate 0.8.2 UMD，许可证在 docs/fflate-LICENSE.txt）。清单和用户照片不上传。应用导出与 scripts/excel/build.mjs 的原始模板生成相互独立。
- 下载的六张表中，按位置填写列出在库记录和未登记位置，全品类清单仅供补录。保留前 15 列，追加品牌、使用者、单价、批次编号、插画编号、平台或商家、生效日期、续费方式。黄色表头标必填，图库对照用编号和名称，不重复嵌入缩略图。需要恢复其他数据和完整属性时用 JSON。
- 预览按新增、已有、疑似重复、待确认分组，只预选新增。原编号冲突不覆盖。先核对完整位置和所属容器，再用 KB.cascade 和单个 DB.commit 事务新增。原库存有变动需要重新预览。名称匹配只供辅助，确认前需人工复核。批量管理支持品牌、使用者、来源，留空保留旧值。
- 「其他 → 会员与权益」复用重要资料属性及合同插画，记录平台、生效日期、续费方式和到期日。会员不填密码、卡密或支付凭据。线上位置用自定义路径，实体卡选完整柜层。
- 物品页空间统计按全屋在库数据计算，分单位统计数量。未登记位置不代表实际有空位。收纳容器入口和分层图可点选物品，最近移动展示最近 20 条，完整历史见物品详情。

## 2026-12-27 · 第九期 E · 显示与性能

- 缓存 v51。「我的 → 首页自定义」管理七个模块，旧偏好保留，问候卡和快捷入口默认排在前面。版本记录在「我的」。库存视图偏好存储在 personal.stockStyle，默认插画，紧凑模式保留完整位置、状态和操作。
- 同一库存分组每次渲染 24 条，临期较多时按一级分类单独分页。筛选条件不变时保留加载数量。filteredIds 和 selectedIds 覆盖所有筛选结果，批量操作不能仅从已显示的 DOM 取编号。切换筛选后清空勾选。
- 添加物品按类型隐藏部分空白选填项，仍可展开。弹层使用 visualViewport 适配软键盘，关闭后恢复按钮焦点，Escape 关闭最上层。移动端自动测试不能替代 iOS 真机键盘测试。
- 新物品照片长边最多 720 像素，压缩目标 100 KiB。菜谱和饮食照片长边最多 1000 像素，目标 180 KiB。过大时逐次缩小至满足目标或长边不超过 240 像素。相同照片检查比较在库物品的照片数据，不做相似图识别，不删除、不改写历史图片。

## 2026-12-27 · 第九期 C · 收藏与借还

- 缓存 v52。「物品 → 收藏图鉴与借还」汇总在库收藏品、已收藏及带纪念信息的物品，每次显示 18 批。切换筛选查看借还、闲置、配件和凭证。按完整位置显示，沿用照片及图库。
- 编辑页「收藏、借还与凭证」沿用 borrower 和 accessories，新配件以 parts 记录逐件勾选状态。借出按整批登记，归还保存 loans 历史和原位置。借出不改变库存，约定日期仅在应用内标识。闲置处理为意向标记。
- 每批可附一张 receipt 图片，长边最多 1400 像素，压缩目标 260 KiB。凭证、故事和借还历史随 JSON 保存，Excel 库存模板不含这些新增字段。个人凭证不要提交到仓库。

## 回归与发布

```powershell
node scripts/test-gallery.cjs
node scripts/test-household.cjs
node scripts/test-stockbook.cjs
node scripts/test-display.cjs
node scripts/test-nutrition.cjs
node scripts/test-share.cjs
node scripts/test-mobile.cjs
git diff --check
git status -sb
```

依赖沿用本机 node_modules/devtools 和 node_modules/browser-tests。真实设备发布由用户推送 main 后进行。
