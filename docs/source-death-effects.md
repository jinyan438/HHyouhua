# 阵亡消逝

阵亡改用本地三国杀客户端 `OtherEffect/FX_duiju_WJdie` 的 `play`：30 帧灰烬、原版普通与叠加双层混合，共 1 秒。曾显示求桃抓痕的武将同时播放 `FX_duiju_WJdie_liefeng` 的 `play2`，约 0.9 秒后彻底消散；与原版保留抓痕实例的行为一致。红色“救我”仍随求桃轮次结束移除。阵亡标记、语音、身份显示及阵亡规则沿用原有流程。

原始骨骼与图集保存在 `assets/death-effects/`，贴图从 APK 的 ASTC 4×4 KTX 解码成透明 PNG，不重绘、调色或改变帧率。`sources.json` 记录原文件、缓存键、SHA-256 及客户端 `ShowDeadFlag`、`playWjDieHuiEffect`、`playLieFengDisappearEffect` 的调用证据。可运行 `tools/import-death-effects.py` 重新提取，依赖 Pillow 与 texture2ddecoder。

`src/effects/sourceDeathEffects.js` 复用扩展独立的 Spine 4.0 运行库及渲染器，按原生 174×232 座位的较小缩放比例显示，灰烬位于牌面中心，抓痕相对中心右移 8、上移 36；每帧跟随武将牌移动、尺寸和界面缩放。使用独立浮层避开阵亡牌的灰度和裁切，多个角色各自播放一次。`$dieAfter` 接入原有死亡、广播及录像路径，替换旧 `effect_zhenwang`，不再追加旧特效的 250ms 定时器。

资源预加载、复活、角色移出、关闭动画、页面隐藏、加载失败及游戏结束均有清理路径。最后一名角色的动画播放完成后，胜负画面再出现；奖励、录像、计分与胜负判定仍同步按引擎执行。没有动画时立即显示结算，资源加载异常也不会无限等待。

检查命令：`node --test tests/source-death-effects.test.mjs tests/rescue-flow.test.mjs tests/game-result-flow.test.mjs tests/source-damage-effects.test.mjs tests/source-card-compilation.test.mjs`。43 项通过，包含原始资源哈希、骨骼帧率和混合模式、引擎实际死亡入口、并发播放、复活与迟到加载取消、最终阵亡到胜负画面的衔接。实际浏览器 WebGL 检查覆盖六种武将主题、三种窗口/尺寸/缩放组合，共 18 组；核对非空绘制、牌面中心和裂痕偏移、结算衔接与节点、计时器、帧回调清理。脚本及截图位于工作区 `artifacts/hh-death-effects-20261202/`。
