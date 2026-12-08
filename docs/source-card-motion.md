# 原版卡牌移动与动作动画对齐说明

对照 `E:\AI\sanguosha\sanguosha2\work\main.js`（Laya 4.0.2 身份局客户端）与 `E:\AI\sanguosha\sanguosha2\yoka.game_g_android_4.0.2.apk` 实际图集/骨骼资源，补齐并修正 `HH优化` 中仍沿用旧十周年 UI 数值、CSS 模仿或缺失的卡牌移动及动作动画逻辑。

## 原版资源提取（`tools/import-card-motion-assets.py` -> `assets/card-motion/`）

全部资源均按图集矩形无损裁剪或从 APK 缓存直提，来源、图集坐标、尺寸与 SHA-256 记录在 `assets/card-motion/assets.json`（APK 与 `main.js` 仅记录路径、字节数与修改时间，不计算大文件哈希）：

- **图集贴图**：
  - `change_card_bg2.png`（`110×44`）：中央牌区底部动作说明栏底图（`oCs`）。
  - `card_mask_face.png`（`40×40`）：不可选/压暗遮罩（`Rns.createBmpMask`）。
  - `normalcard_selected2.png`（`84×84`）：卡牌选中外发光边框（`Rns.UpdateSelectedBorder`）。
  - `judge_status_0.png`、`judge_status_1.png`、`judge_status_2.png`（`62×56`）：判定进行中与被无懈抵消状态章（`AMt.UpdateJudgeStatusEffect` / `oCs.PlayJudgeAnimate`）。
  - `Decide_LeBuSiShu_S_new.png`、`Decide_BingLiangCunDuan_S_new.png`、`Decide_ShanDian_S_new.png` 与 `DecideLeBuSiShu_new.png`、`DecideBingLiangCunDuan_new.png`、`DecideShanDian_new.png`（`37×39`）：自己与他人判定区标记图标（`_ns.UpdateCardFace`）。
  - `decideCardUI_queue_arrow_light.png`（`18×25`）与 `decideCardUI_queue_arrow_gray.png`（`14×21`）：多张延时锦囊等待判定队列箭头（`_ns.ShowInQueue`）。
- **Spine 4.0.56 骨骼动画**：
  - `panding/panding.{skel,atlas.txt,png}`：判定生效（`play`）/ 判定失效（`play2`）骨骼效果。
  - `decide-icons/FX_BLCD_icon.{skel,atlas.txt,png}` & `decide-icons/FX_LBSS_icon.{skel,atlas.txt,png}`：兵粮寸断（`yAdjust=+7`）与乐不思蜀（`yAdjust=0`）判定区循环图标动画。
  - `equip-saoguang/FX_PaiJu_ZhuangBei_saoguang.{skel,atlas.txt,png}`：装备触发扫光动画（整栏 `play` / 半栏双马 `play2`）。

## 代码修正点与原版对齐细节

1. **中央牌区（`GMt` + `oCs` + `VUt`）与跨区飞牌/手牌缓动（`Zv` + `xvi` + `sys_game_pause` + `h5_global_conf`）**：
   - 对照现网 `sys_game_pause.json`（`pauses.newcommon`：`id=20` `CardFlyFromGetTime=700ms`、`id=21` 留空回退 `250ms`、`id=23` `CardUpTime=300ms`、`id=29` `CardFlyFromGetAlphaTime=400ms`）与 `h5_global_conf.json`（`CardsDisapear = "3.5;0.1;0.9;0.1;0.55"`）：
   - 仅进入中央牌区的牌（`playerThrowordered2` 非 `fixed` 卡牌，标记 `.hh-stack-card`）使用 `250ms sineOut`（`cubic-bezier(0.39, 0.575, 0.565, 1)`，仅过渡 `transform`）；经 `cardMoveTo` / `cardMoveDelete` 由场上飞向玩家（含顺手牵羊等得牌/移动牌路径）标记 `.hh-card-fly-get`，与回退路径 `#arena > .card.thrown:is(.drawingcard, .gainingcard)` 一并采用原版 `700ms sineOut` 与 `400ms` 淡出（`CARD_ANIMATION.MOVE_DELETE_DELAY = 700`、`playerDraw`/`playerGain2`/`playerGive` 回退 `delayRemoveCards(cards, 800, 400)`）；其余非牌堆 `.card.thrown` 保留 `460ms` 默认过渡。
   - `cardMoveTo` 在拾取中央牌区卡牌时主动取消 `_hhClearTimer` 并清除 `.hh-stack-removing` / `.invalided`，同时 `layout.clearout` 定时器和清理回调会在 `card.fixed` 置为 `true` 时提前退出，避免中途移除正在飞向玩家的卡牌。
   - 对 `#arena > .card.thrown:not(.hh-skill2025-vcard-bar)::before` 与 `#arena > .card.thrown:not(.invalided) > .card-mask` 禁用 `transition`，防止 `150ms` 子节点过渡事件冒泡提前触发 `listenTransition()` 打断出牌/锦囊结算。
   - 手牌重排与抬升及回退摸牌（`layoutHandDraws`）统一使用 `300ms sineOut`（`VUt.CardUpTime`）。
   - 目标指示线（`cUt`/`dUt`/`VUt.LineSpeed`）：`src/effects/line.js` 与 `src/effects/config.js`（`LINE_SPEED: 500`、`LINE_SPEED_MOBILE: 400`、`LINE_DELAY: 0`）改按 `500ms`（桌面）/ `400ms`（移动端）`sineOut` 展开后立即以同速 `sineOut` 收拢（共 `1000ms`/`800ms`，去掉旧版 `~243ms` + 空等停顿与帧率线性插值，并钳制 `deltaTime <= 100ms`）；`playerLine` 在默认 `zhishixian` 模式下同步向 `game.linexy` 传入 `duration: 1500`/`1200` 并配合 `.linexy:not(.drag)` `sineOut` 曲线。
   - 2025 移动/整理弹窗：`sourceZoneDialog`（`ZSs` 移牌）对齐 `Yki.Run` 默认 `300ms linear`，`sourceMoveDialog`（`$Ss` 改放/观星）对齐 `150ms linear`。
   - `playerThrowordered2` 的无来源起始坐标去掉旧十周年 `-0.08 * width` 偏移，改为中央牌区基准位置 `(w - cw)/2, (h - ch)/2 - 15*unit`。
   - `layout.clearout` 改用现网 `CardsDisapear` 的 `HalfFade` 与退出流程：加入 `.invalided` 后延迟 `550ms`（`FAD_DELAY`）用 `100ms` 线性将牌面/花色/点数/转化条淡至 `0.4`、说明文字淡至 `0.7`（移除纯黑 `card-mask`）；`1550ms`（`550 + 100 + 900ms`）后添加 `.hh-stack-removing` 用 `100ms` 线性淡出并移除。
   - `playerPhaseJudge` 保持 `getDui().delay(451)`，保证延时锦囊弹出可读性。
2. **叠层贴图与转化横条（`Rns` + `oCs`）**：
   - `src/styles/source-card-motion.css` 启用 `normalcard_selected2.png`、`card_mask_face.png`、`change_card_bg2.png`（`#CAB99D` SemiBold）。
   - `src/ui/card-utils.js` 在中央转化牌/虚拟牌创建 `.temp-name` 时通过 `resolveVCardBarFile` 自动匹配 `assets/move-dialog/vcard-bars/*.png`（`123×35` 贴在 `x=1, y=72`），无对应贴图时回退原版 `SetChangeLabel`（`#FFF0BE` + `#2F1D0B` 描边）。
3. **延时锦囊、判定流程与装备扫光（`src/ui/sourceJudgeMotion.js` + `src/features/judgeMotion.js`）**：
   - 使用延时锦囊时让牌先按中央牌区正常亮相；进入 `addJudge` / `addVirtualJudge` 后由 `handlesMoveDelete` 接管并交由 `placed` 启动单次二阶段飞入（Stage 1 `200/267ms sineOut` 原位居中放大至 `1.1×` 并轻抬 → Stage 2 `367ms sineOut` 缩至 `0.1` 飞入判定图标中心，`1200ms` watchdog 兜底），避免重影、头像瞬移与巨幅放大；到达前隐藏判定区新图标。
   - 判定区支持原版自己/他人图标（`background-size: 62% 65%` 对齐旧版核心图案视效）、循环 Spine 图标（按 `iconBaseSize: 68` 缩放对齐旧版标记尺寸）、多牌队列等比缩放亮/灰箭头与暗化、移除时 `300ms linear` 滑移重排。
   - `playerPhaseJudge` 改由 `playPhaseJudge` 沿用卡牌居中 `transform-origin` 从判定图标坐标 `scale(0)` 以 `200ms linear` 弹出至最终展示位（无坐标跳变）并附着 `judge_status_0.png`，无懈取消时切换 `judge_status_2.png`。
   - `handleJudgeTag` 替换旧 Spine 3.8 `effect_panding`：等待期间显示 `judge_status_0.png`，结果阶段播放原版 Spine 4.0 `panding.skel`（`play` / `play2`）并保持 `1500ms` 后用 `300ms` 线性淡出。
   - `sourceCardAnimations.js` 装备技能发动时同步触发 `playEquipSaoGuang` 在装备条上播放 `FX_PaiJu_ZhuangBei_saoguang.skel`（整栏 `play` / 半栏双马 `play2`）。
4. **自己获公开牌缩放平滑过渡（`src/features/drawMotion.js`）**：
   - `prepareHand` 记录 `origin.width / card.offsetWidth` 作为 `fromScale`，使自己从中央明牌区（`0.87×`）得牌时在 `300ms sineOut` 滑入过程中平滑放大至手牌尺寸，不再瞬间跳变。

## 验证

- 运行 `node --test tests/source-card-motion.test.mjs` 与全量回归 `node --test tests/*.test.mjs`。
