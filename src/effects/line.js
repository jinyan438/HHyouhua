"use strict";

/**
 * @fileoverview 连线特效模块，处理玩家间的连线动画效果
 */

import { lib, game, ui, get, ai, _status } from "noname";
import { CONFIG } from "./config.js";

const sineOut = p => Math.sin(Math.min(Math.max(p, 0), 1) * (Math.PI / 2));

/**
 * 绘制连线特效
 * @param {number[]} dots - 坐标数组 [x1, y1, x2, y2]
 * @returns {void}
 */
export function drawLine(dots) {
	decadeUI.animate.add(
		function (source, target, e) {
			const ctx = e.context;
			ctx.shadowColor = "yellow";
			ctx.shadowBlur = 1;

			const duration = Math.max(1, Number(decadeUI.isMobile?.() ? CONFIG.LINE_SPEED_MOBILE : CONFIG.LINE_SPEED) || 500);
			const delay = Math.max(0, Number(CONFIG.LINE_DELAY) || 0);
			const dt = Math.min(Math.max(Number(e.deltaTime) || 0, 0), 100);
			this.elapsed = (this.elapsed || 0) + dt;

			const total = duration * 2 + delay;
			if (this.elapsed >= total) return true;

			let head = 1;
			let tail = 0;
			if (this.elapsed < duration) {
				head = sineOut(this.elapsed / duration);
			} else if (this.elapsed >= duration + delay) {
				tail = sineOut((this.elapsed - duration - delay) / duration);
			}

			const lerp = decadeUI.get.lerp;

			e.drawLine(
				lerp(source.x, target.x, tail),
				lerp(source.y, target.y, tail),
				lerp(source.x, target.x, head),
				lerp(source.y, target.y, head),
				CONFIG.LINE_COLOR,
				CONFIG.LINE_WIDTH
			);
			return false;
		},
		true,
		{ x: dots[0], y: dots[1] },
		{ x: dots[2], y: dots[3] }
	);
}
