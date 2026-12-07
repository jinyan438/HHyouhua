# 原版 2025 技能弹窗系列移植说明

素材与逻辑完整移植自 `E:\AI\sanguosha` 内 Laya 4.0.2 客户端（`sanguosha2/work/main.js` `rki` / `Z2i` 弹窗体系与 `extract/laya` 图集、`yoka.game_g_android_4.0.2.apk` 骨骼动画）。`assets/move-dialog/sources.json` 记录全部源文件、裁剪区域、尺寸与 SHA-256。

## 资源组成

- **窗口底板（`/res/assets/BigBg/`）**：
  - `bg-big-half.png`（`873×495`）/ `bg-big.png`（`1746×495`）：`winStyle = 1 / 4` 双行及多区域弹窗镜像底板。
  - `bg-small-half.png`（`874×415`）/ `bg-small.png`（`1748×415`）：`winStyle = 2` 单行弹窗镜像底板。
  - `bg-decide-half.png`（`722×352`）/ `bg-decide.png`（`1444×352`）：`winStyle = 3` 判定弹窗镜像底板。
  - `bg-ex.png`（`gamewindow.atlas` `skill2025_bg_ex`）：三行及以上高内容区的纵向扩展底图。
- **标题显隐与通用组件（`gamewindow.atlas` / `gameBase.atlas` / `cards.atlas` / `baseUI1.atlas`）**：
  - `window-hide.png`（`skill_window_close`）：标题右侧原版隐藏弹窗按钮；点击后收起弹窗并在左下侧（设计坐标 `90, H-300`）显示 `window-show-btn.png`（`window_btn_0_4_2024`，“显示弹窗”）。
  - `title-vertical.png` / `title-horizontal.png`（`yxt`）：`44×160` 纵向及横向牌区胶囊标签（`#D9AD7E`）。
  - `card-slot.png`（`qLt`）：暗纹空牌槽（带居中水印文字 `#A28168`）。
  - `card-back.png`（`EmptyCard_png` `126×174`）：暗置手牌与 AI 观星排列时的原版“三国杀”牌背。
  - `card-selected-frame.png` + `card-selected-check.png` + `card-mask.png`：原版弹窗卡牌外发光选框、居中对勾与不可选/已选走压暗遮罩。
  - `avatar-border.png`（`shopitem_border_0`）与 `avatar-name-bg.png`（`window_white`）：`Pki / wns` 共用小头像边框与势力名条底图，供五谷丰登选牌归属及拼点槽位使用。
  - `option-normal.png` / `option-select.png` / `option-disable.png` / `option-lock.png`：多选及分支文本项底图与锁定图标。
  - `vcard-bars/*.png`（30 张 `C_*_Nor.png`）：虚拟牌名转化横条。
  - `pindian-result/FX_eff_yingmeiying.{skel,atlas.txt,png}`：拼点胜负 Spine 4 骨骼动画（`play` 为拼点赢，`play2` 为拼点没赢）。

## 模块分工

- `src/ui/sourceSkillWindowCore.js`：750p 设计舞台与 `126×174` 原版牌面比例换算（`computeSkillWindowMetrics`）、`winStyle 1..4` 底板切换、渐变描边标题、显隐切换（`window-hide` / `window-show-btn`）、`yxt` 标签、`qLt` 空槽、`wns` 武将徽章及原版倒计时条。
- `src/ui/sourceMoveDialog.js`：
  - 玩家自身 `chooseToMove` / `chooseToMove_new`（观星、恂恂、涉猎、称象、罪论、七星、严教等）：保留全部原生 `.button` 节点、拖拽副本与交换动画，对齐 `126×174` 牌槽与 `13px` 原版槽距（恂恂支持 4+2 槽位，单行使用 `bg-small`，三行及以上启用 `bg-ex`）。
  - 非自身角色 / AI 实时排列展示（`setupSourceAiMovePreview`）：AI 执行观星/恂恂等排序时同步弹出 2025 窗口，展示暗置牌背（公开牌技能展示明牌）、`{武将名}正在排列卡牌` 提示与倒计时条，并按 AI 最终结果实时平滑移入顶/底牌槽。
- `src/ui/sourceZoneDialog.js`：
  - `choosePlayerCard` / `discardPlayerCard` / `gainPlayerCard`（顺手牵羊、过河拆桥、反馈、寒冰剑等）：手牌区支持暗置牌背与多牌叠放，装备区渲染固定 5 槽（`武器`、`防具`、`防御马`、`进攻马`、`宝物`），判定区渲染固定 3 槽（`闪电`、`乐不思蜀`、`兵粮寸断`），卡牌自动落入对应槽位。
  - `moveCard`（张郃巧变等场上移牌）：上下双角色各 5 装备槽 + 3 判定槽，不可移牌压暗展示，点击选中时卡牌平滑移入目标对应槽位并在原位保留半透明残影。
- `src/ui/sourceGeneralDialogs.js`：
  - `五谷丰登`（`mSs`）：4 列网格（`<=4` 张用 `bg-small`，`>4` 张用 `bg-big`），被选走的牌保留原位压暗并叠加选牌角色头像及势力名条，底部同步当前选牌角色提示。
  - 虚拟牌转化（`USs`）、分支选项（`VSs` / `.tdnode`）与通用选牌/看牌（`tEs` / `ySs`）：按内容自动匹配单/多行窗口样式，排除开局选将、纯提示条与中部揭示牌堆。
- `src/ui/sourcePindianWindow.js`：接管 `playerCompare` / `playerCompareMultiple`（保留联机广播与录像记录），使用 2025 拼点窗口展示双方/多方牌槽、武将徽章、牌顶“点数：X”及 `soft-divider.png` 分隔线，并在发起者牌面播放 `FX_eff_yingmeiying` 骨骼动画。
- `src/ui/dialogCardSizing.js` 与 `src/ui/dialogVisibility.js`：识别 `.hh-skill2025-window` 后自动让出卡牌缩放与控制栏显隐按钮，避免重复注入控件或覆盖 `126×174` 几何尺寸。

## 验证与收尾（2026-12-07）

已修正原生 `textbutton` 的独立 caption 结构、长卡牌列表滚动、旧 `.buttons` 缩放过渡、拼点空槽遮挡牌面，以及窄屏下的内容溢出和竖屏底部预留。拼点胜负等待原生结算结果，显示技能修正后的点数；连续多人拼点按轮次刷新，不沿用上一轮结果。

验证脚本位于工作区 `artifacts/hh-skill-dialog-20261207/verify-browser.mjs`，直接启动无名杀与 HH优化，覆盖原生两种移牌、触摸拖拽、拆顺牌区、场上移牌、五谷丰登、文本选项、虚拟牌、35 张牌滚动、拼点 Spine 动画及 AI 暗置排序。桌面 `1650×750`、手机竖屏 `390×844`、横屏 `844×390` 的截图和检查记录保存在同目录。

`node --test tests/*.test.mjs` 可运行扩展全部回归。更新清单仅重算本次修改且经元数据确认小于 10 MiB 的文件条目；桌面 `dist/extension/HH优化` 与 Android assets 中的同名扩展同步本次文件，并保留同步前备份。

### 易城等定量交换窗口

只允许两张牌互换、不允许向空区移动的 `chooseToMove`，按各区原有牌数绘制槽位。例如易城展示 5 张牌、手牌 7 张时使用 `5+7` 槽，观星等自由移牌窗口继续保留可接收卡牌的空槽。

动态牌区名称拆为竖排“牌堆顶”和上方横排的原生点数比较（如“现33 < 原41”），随原生交换结果更新。排序窗口展开时临时隐藏相同卡牌的中央展示副本，收起或关闭时恢复，保留 `card.clone` 供后续获得牌动画使用。AI 排列同样遵守区域容量，已公开的牌保持明置，未公开的手牌仍用牌背。

复现与截图：`artifacts/hh-yicheng-dialog-20261207/`。浏览器验证调用原版 `olyicheng.content` 创建列表、过滤条件和点数回调，再通过原生拖拽交换卡牌。

### 五谷丰登与拼点小头像

按原版 `Pki.createChild / wns.refreshData / Rns.SetChangeLabel` 的绘制顺序放置底框、头像、势力底条和横排武将名，避免不透明底框盖住内容。组件为 `106×106`，头像位于 `(4,4,98,97)`，名条位于 `(4,74,98,28)`；五谷丰登归属标记缩放为 `0.75`。底条颜色及文字描边采用原版势力配色。

头像沿用玩家当前皮肤；未取得背景时交给原生角色图片解析器，兼容别名、扩展和数据库图片。裁剪与欢乐对决选将界面一致，使用 `cover / center 20%`。武将名使用角色 ID 的横排简称；国战暗将保持匿名，已亮副将使用对应头像。归属解析保留原生重名座位标记，后续名字或皮肤变化可刷新徽章。

`tools/import-general-badges.py` 仅从原 APK 中读取经大小检查的图集条目，提取上述两张小图片；原 APK 和客户端脚本仅记录路径、大小、修改时间。禁止对大于或等于 10 MiB 的文件计算内容哈希。复现与截图保存在 `artifacts/hh-general-badges-20261207/`。

本次回归 712 项通过、0 项失败；整份原版脚本的旧哈希检查因 10 MiB 限制跳过，其余手牌逻辑对照继续执行。真实游戏验证覆盖桌面全系列弹窗，以及 `1280×583`、`390×844`、`844×390` 下的五谷丰登和拼点，共 20 个场景。

### 骋烈等选牌后指定场上目标的窗口

`chooseButtonTarget` 等同时包含牌按钮和目标过滤器的弹窗采用居中的窄底板，底板不拦截场上角色的点击。保留原生 `selectButton`、`selectTarget`、`filterTarget` 和确认结果，骋烈每次选择一张牌及一名目标；交换阶段继续执行原生过滤器，只允许交换一张手牌。牌区标题去掉重复的技能名和“你的”字样。

2025 标题显隐按钮接管该窗口的显示控制，避免原生事件再创建一个“隐藏窗口”按钮。选牌期间隐藏对应中央展示副本及其子节点，保留副本位置供获得牌动画复用，关闭后恢复；这也修正了单独设置 `visibility` 时仍可能露出点数、花色和展示文字的问题。

复现与截图：`artifacts/hh-chenglie-dialog-20261207/`，调用原生 `olchenglie.content` 和 `chooseButtonTarget`。验证单张交换、拒绝第二组无关交换、点击场上角色、显隐后保留选择，以及原生确认返回的牌和目标引用。

本次回归 713 项通过、0 项失败，按大文件禁令跳过 1 项整文件哈希检查；桌面全系列及骋烈横竖屏、触摸选择共 22 个浏览器场景通过。
