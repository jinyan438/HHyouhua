import { decodeKillCombo, KillComboRenderer, loadSpine4Runtime, readSpine4Asset, loadSpine4Image } from "../effects/killCombo.js";
import { resolveSkillAssetUrl } from "../ui/sourceSkillWindowCore.js";
import {
	nativeStackMotion,
	nativeJudgeMotion,
	judgeEntryPlan,
	judgeArrivalPose,
	judgePoseTransform,
	judgeMotionFrames,
	judgePhasePopFrames,
	resolveOriginalJudgeIcon,
} from "../ui/sourceJudgeMotion.js";

const SPINE_SPECS = Object.freeze({
	"panding:play": { folder: "panding", name: "panding", action: "play", page: "panding.png" },
	"panding:play2": { folder: "panding", name: "panding", action: "play2", page: "panding.png" },
	"FX_BLCD_icon:play": { folder: "decide-icons", name: "FX_BLCD_icon", action: "play", page: "FX_BLCD_icon.png" },
	"FX_LBSS_icon:play": { folder: "decide-icons", name: "FX_LBSS_icon", action: "play", page: "FX_LBSS_icon.png" },
	"saoguang:play": { folder: "equip-saoguang", name: "FX_PaiJu_ZhuangBei_saoguang", action: "play", page: "FX_PaiJu_ZhuangBei_saoguang.png" },
	"saoguang:play2": { folder: "equip-saoguang", name: "FX_PaiJu_ZhuangBei_saoguang", action: "play2", page: "FX_PaiJu_ZhuangBei_saoguang.png" },
});

export function setupJudgeMotion({ lib, game, ui, get, _status }, environment = {}) {
	if (game.hhJudgeMotion) return game.hhJudgeMotion;
	const env = {
		document: globalThis.document,
		loadSpine: loadSpine4Runtime,
		readText: url => readSpine4Asset(url, false),
		readBinary: url => readSpine4Asset(url, true),
		loadImage: loadSpine4Image,
		createRenderer: canvas => new KillComboRenderer(canvas),
		Observer: globalThis.MutationObserver,
		now: () => performance.now(),
		requestFrame: cb => requestAnimationFrame(cb),
		cancelFrame: id => cancelAnimationFrame(id),
		setTimer: (fn, ms) => setTimeout(fn, ms),
		clearTimer: id => clearTimeout(id),
		...environment,
	};

	const assetBase = `${lib?.assetURL || ""}extension/HH优化/assets/card-motion/`;
	const states = new WeakMap();
	const sources = new WeakMap();
	const heldClones = new Map();
	const activeFlights = new Set();
	const activePhases = new Set();
	const spineCache = new Map();
	const spinePending = new Map();
	const spineFailed = new Set();
	const activeSpines = new Set();
	const loopSpines = new Map();
	const zoneObservers = new WeakMap();
	const knownJudgeRects = new WeakMap();

	let root = null;
	let canvas = null;
	let renderer = null;
	let rafId = null;
	let generation = 0;
	let graphicsFailed = false;

	const enabled = () => lib.config?.animation !== false && !game.chess && !!ui.arena;
	const spineEnabled = () => enabled() && !graphicsFailed && !env.document?.hidden;
	const assetUrl = rel => resolveSkillAssetUrl(`assets/card-motion/${rel}`, { lib, doc: env.document || ui.arena?.ownerDocument });

	function localRect(node) {
		const arena = ui.arena;
		const area = arena?.getBoundingClientRect?.();
		const rect = node?.getBoundingClientRect?.();
		if (!rect?.width || !rect.height || !area?.width || !area.height || !arena.offsetWidth || !arena.offsetHeight) return null;
		const sx = area.width / arena.offsetWidth;
		const sy = area.height / arena.offsetHeight;
		return {
			left: (rect.left - area.left) / sx,
			top: (rect.top - area.top) / sy,
			width: rect.width / sx,
			height: rect.height / sy,
		};
	}

	function consumeHeldClone(clone) {
		if (!clone) return;
		const timerId = heldClones.get(clone);
		if (timerId != null) {
			env.clearTimer(timerId);
			heldClones.delete(clone);
		}
		if (clone._hhClearTimer) {
			env.clearTimer(clone._hhClearTimer);
			clone._hhClearTimer = null;
		}
		const idx = ui.thrown?.indexOf?.(clone) ?? -1;
		if (idx >= 0) ui.thrown.splice(idx, 1);
		clone.remove?.();
	}

	function judgeMarkIcon(node) {
		return node?.querySelector?.(".judge-mark > .judge") || node;
	}

	function resolveJudgeCardName(node) {
		return node?.viewAs || node?.name || "";
	}

	function findMatchingJudgeNode(player, source, cardName) {
		const children = Array.from(player?.node?.judges?.children || []);
		return (
			children.find(
				n =>
					!n.classList?.contains("removing") &&
					(n === source || (source?.cardid && n.cardid === source.cardid) || n.cards?.includes?.(source) || n[n.cardSymbol]?.cards?.includes?.(source) || (cardName && resolveJudgeCardName(n) === cardName))
			) || null
		);
	}

	// ==================== Spine 4.0 Overlay Engine ====================

	function ensureRenderer() {
		if (renderer) return renderer;
		if (!env.document) return null;
		root = env.document.createElement("div");
		root.className = "hh-judge-motion-layer";
		root.setAttribute("aria-hidden", "true");
		Object.assign(root.style, {
			position: "absolute",
			inset: "0",
			width: "100%",
			height: "100%",
			pointerEvents: "none",
			zIndex: "190",
			overflow: "hidden",
		});
		canvas = env.document.createElement("canvas");
		Object.assign(canvas.style, {
			position: "absolute",
			inset: "0",
			width: "100%",
			height: "100%",
			pointerEvents: "none",
		});
		root.appendChild(canvas);
		canvas.addEventListener?.("webglcontextlost", e => {
			e.preventDefault();
			stopAllSpines();
			spineCache.clear();
			renderer = null;
		});
		try {
			renderer = env.createRenderer(canvas);
			return renderer;
		} catch {
			graphicsFailed = true;
			root?.remove();
			root = canvas = null;
			return null;
		}
	}

	async function loadSpineModel(specKey) {
		const spec = SPINE_SPECS[specKey];
		if (!spec || spineFailed.has(specKey)) return null;
		if (spineCache.has(specKey)) return spineCache.get(specKey);
		if (spinePending.has(specKey)) return spinePending.get(specKey);
		const job = (async () => {
			const owner = ensureRenderer();
			if (!owner) return null;
			const base = `${assetBase}${spec.folder}/`;
			const [spine, atlasText, skelBytes, img] = await Promise.all([
				env.loadSpine(),
				env.readText(`${base}${spec.name}.atlas.txt`),
				env.readBinary(`${base}${spec.name}.skel`),
				env.loadImage(`${base}${spec.page}`),
			]);
			if (owner !== renderer) return null;
			const model = decodeKillCombo(spine, { action: spec.action }, atlasText, skelBytes, { [spec.page]: img });
			owner.upload(model);
			spineCache.set(specKey, model);
			return model;
		})();
		spinePending.set(specKey, job);
		try {
			return await job;
		} catch (err) {
			spineFailed.add(specKey);
			console.warn(`[HH优化] 卡牌动作骨骼加载失败：${specKey}`, err);
			return null;
		} finally {
			spinePending.delete(specKey);
		}
	}

	function stopSpineInstance(instance) {
		if (!activeSpines.delete(instance)) return;
		if (instance.loopNode && loopSpines.get(instance.loopNode) === instance) {
			loopSpines.delete(instance.loopNode);
			instance.loopNode.classList?.remove("hh-judge-spine-active");
		}
		if (!activeSpines.size) {
			if (rafId != null) {
				env.cancelFrame(rafId);
				rafId = null;
			}
			root?.remove();
		}
	}

	function stopAllSpines() {
		generation++;
		for (const instance of [...activeSpines]) stopSpineInstance(instance);
		loopSpines.clear();
		if (rafId != null) {
			env.cancelFrame(rafId);
			rafId = null;
		}
		root?.remove();
	}

	function computeSpinePlacement(instance, canvasRect) {
		const rect = instance.anchor?.isConnected !== false && instance.anchor?.getBoundingClientRect?.();
		if (!rect?.width || !rect.height) return null;
		const scale = instance.scaleFromRect ? instance.scaleFromRect(rect) : rect.width / nativeJudgeMotion.cardWidth;
		const yAdjust = (instance.yAdjust || 0) * scale;
		return {
			x: rect.left - canvasRect.left + rect.width / 2,
			y: rect.top - canvasRect.top + rect.height / 2 + yAdjust,
			scale,
			holdLastFrame: !!instance.holdLastFrame,
		};
	}

	function tickSpines(now) {
		rafId = null;
		if (!renderer || !canvas || !activeSpines.size) return;
		const canvasRect = canvas.getBoundingClientRect?.();
		if (!canvasRect?.width || !canvasRect.height) {
			stopAllSpines();
			return;
		}
		let first = true;
		for (const instance of [...activeSpines]) {
			if (!spineEnabled() || instance.anchor?.isConnected === false) {
				stopSpineInstance(instance);
				continue;
			}
			const elapsedMs = Math.max(0, now - instance.start);
			const durationMs = instance.model.animation.duration * 1000;
			if (!instance.loop && elapsedMs >= (instance.totalMs || durationMs)) {
				stopSpineInstance(instance);
				continue;
			}
			const placement = computeSpinePlacement(instance, canvasRect);
			if (!placement) {
				stopSpineInstance(instance);
				continue;
			}
			let sampleTime = elapsedMs / 1000;
			let alpha = 1;
			if (instance.loop) {
				sampleTime = instance.model.animation.duration > 0 ? sampleTime % instance.model.animation.duration : 0;
			} else if (instance.fadeDelayMs != null && instance.fadeMs) {
				sampleTime = Math.min(sampleTime, instance.model.animation.duration);
				if (elapsedMs >= instance.fadeDelayMs) {
					alpha = Math.max(0, 1 - (elapsedMs - instance.fadeDelayMs) / instance.fadeMs);
				}
			}
			const prevAlpha = instance.model.skeleton.color.a;
			instance.model.skeleton.color.a = alpha;
			try {
				renderer.draw(instance.model, sampleTime, { ...placement, clear: first });
				first = false;
			} catch {
				stopSpineInstance(instance);
			} finally {
				instance.model.skeleton.color.a = prevAlpha;
			}
		}
		if (activeSpines.size && rafId == null) {
			rafId = env.requestFrame(tickSpines);
		}
	}

	async function startSpine(specKey, anchor, opts = {}) {
		if (!spineEnabled() || !anchor || anchor.isConnected === false) return null;
		const token = opts.token ?? generation;
		const model = await loadSpineModel(specKey);
		if (!model || token !== generation || !spineEnabled() || anchor.isConnected === false) return null;
		if (!Object.keys(model.textures).length) renderer?.upload(model);
		if (!root || !canvas) return null;
		const host = ui.window || env.document.body;
		if (root.parentNode !== host) host.appendChild(root);
		const instance = {
			specKey,
			model,
			anchor,
			start: env.now(),
			loop: !!opts.loop,
			holdLastFrame: !!opts.holdLastFrame,
			fadeDelayMs: opts.fadeDelayMs ?? null,
			fadeMs: opts.fadeMs ?? 0,
			totalMs: opts.totalMs ?? null,
			yAdjust: opts.yAdjust ?? 0,
			scaleFromRect: opts.scaleFromRect,
			loopNode: opts.loopNode || null,
		};
		activeSpines.add(instance);
		if (instance.loopNode) {
			const prev = loopSpines.get(instance.loopNode);
			if (prev && prev !== instance) stopSpineInstance(prev);
			loopSpines.set(instance.loopNode, instance);
			instance.loopNode.classList?.add("hh-judge-spine-active");
		}
		while (activeSpines.size > 32) {
			const oldest = [...activeSpines].find(item => !item.loop) || activeSpines.values().next().value;
			if (!oldest) break;
			stopSpineInstance(oldest);
		}
		if (rafId == null) rafId = env.requestFrame(tickSpines);
		return instance;
	}

	// ==================== Delayed Trick Flight (GMt -> AMt / xvi) ====================

	function finishFlight(state) {
		if (state.finished) return;
		state.finished = true;
		for (const t of state.timers) env.clearTimer(t);
		state.timers.length = 0;
		activeFlights.delete(state);
		if (state.animation) {
			state.animation.onfinish = state.animation.oncancel = null;
			state.animation.cancel();
			state.animation = null;
		}
		const idx = ui.thrown?.indexOf?.(state.clone) ?? -1;
		if (idx >= 0) ui.thrown.splice(idx, 1);
		state.clone.remove();
		if (state.source?.clone === state.clone) delete state.source.clone;
		if (state.judgeNode) {
			state.judgeNode.classList?.remove("hh-judge-waiting");
		} else if (state.target) {
			const matched = findMatchingJudgeNode(state.target, state.source, state.cardName);
			matched?.classList?.remove("hh-judge-waiting");
		}
		if (state.target) decorateJudgeZone(state.target);
	}

	function laterFlight(state, cb, delay) {
		state.timers.push(
			env.setTimer(() => {
				if (state.finished) return;
				try {
					cb();
				} catch {
					finishFlight(state);
				}
			}, delay)
		);
	}

	function tweenFlight(state, pose, duration, sineOut, complete) {
		const from = state.pose;
		state.pose = pose;
		const transform = judgePoseTransform(pose);
		if (typeof state.clone.animate !== "function") {
			state.clone.style.transition = `transform ${duration}ms ${sineOut ? "cubic-bezier(.39,.575,.565,1)" : "linear"}`;
			void state.clone.offsetWidth;
			state.clone.style.transform = transform;
			laterFlight(state, complete, duration);
			return;
		}
		state.clone.style.transition = "none";
		state.clone.style.transform = transform;
		const anim = state.clone.animate(judgeMotionFrames(from, pose, sineOut), { duration, easing: "linear", fill: "none" });
		state.animation = anim;
		let doneCalled = false;
		const done = () => {
			if (doneCalled || state.finished) return;
			doneCalled = true;
			anim.onfinish = anim.oncancel = null;
			anim.cancel();
			if (state.animation === anim) state.animation = null;
			try {
				complete();
			} catch {
				finishFlight(state);
			}
		};
		anim.onfinish = done;
		anim.oncancel = () => finishFlight(state);
		laterFlight(state, done, duration + 80);
	}

	function destinationRect(state) {
		const mark = state.judgeNode || findMatchingJudgeNode(state.target, state.source, state.cardName);
		const icon = judgeMarkIcon(mark);
		const rect = localRect(icon) || localRect(mark) || localRect(state.target?.node?.judges);
		if (rect) return rect;
		const seat = localRect(state.target);
		return seat && { left: seat.left + seat.width * 0.72, top: seat.top + seat.height * 0.85, width: 16, height: 16 };
	}

	function shrinkFlight(state) {
		const dest = destinationRect(state);
		if (!dest || state.clone.isConnected === false) return finishFlight(state);
		const pose = judgeArrivalPose(dest, state.width, state.height, state.plan.endScale);
		tweenFlight(state, pose, state.plan.shrinkMs, true, () => finishFlight(state));
	}

	function prepareFlightState(source, clone, cardName, target, event, originRect) {
		const state = {
			source,
			clone,
			cardName,
			target,
			event,
			originRect,
			judgeNode: null,
			timers: [],
			finished: false,
			shown: false,
		};
		states.set(clone, state);
		if (source) sources.set(source, state);
		activeFlights.add(state);
		clone.fixed = true;
		clone.moveDelete = clone.moveTo = function (player) {
			if (!state.finished && player) state.target = player;
			return this;
		};
		laterFlight(state, () => finishFlight(state), nativeJudgeMotion.watchdogMs);
		return state;
	}

	// ==================== Judge Zone Decoration, Queue Arrows & Slide ====================

	function clearArrow(card) {
		const arrow = card?.querySelector?.(".hh-judge-queue-arrow");
		if (arrow) arrow.remove();
	}

	function ensureArrow(card, isHead) {
		const judgeEl = card?.querySelector?.(".judge-mark > .judge") || card?.querySelector?.(".judge-mark");
		if (!judgeEl) return;
		const doc = card.ownerDocument || env.document;
		let arrow = judgeEl.querySelector?.(".hh-judge-queue-arrow");
		if (!arrow && doc) {
			arrow = doc.createElement("div");
			arrow.className = "hh-judge-queue-arrow";
			judgeEl.appendChild(arrow);
		}
		if (!arrow) return;
		const file = isHead ? "decideCardUI_queue_arrow_light.png" : "decideCardUI_queue_arrow_gray.png";
		arrow.classList?.toggle("is-light", isHead);
		arrow.classList?.toggle("is-gray", !isHead);
		arrow.style.backgroundImage = `url("${assetUrl(file)}")`;
	}

	function observeJudgeZone(player) {
		const container = player?.node?.judges;
		if (!container || !env.Observer || zoneObservers.has(container)) return;
		const observer = new env.Observer(mutations => {
			let removed = false;
			for (const m of mutations) {
				if (m.removedNodes?.length) removed = true;
			}
			if (removed) animateJudgeSlide(player);
			decorateJudgeZone(player);
		});
		observer.observe(container, { childList: true });
		zoneObservers.set(container, observer);
	}

	function snapshotJudgeRects(player) {
		const container = player?.node?.judges;
		if (!container) return;
		const map = knownJudgeRects.get(container) || new Map();
		for (const card of Array.from(container.children || [])) {
			if (card.classList?.contains("removing")) continue;
			const rect = localRect(card);
			if (rect) map.set(card, rect);
		}
		knownJudgeRects.set(container, map);
	}

	function animateJudgeSlide(player) {
		const container = player?.node?.judges;
		if (!container || !enabled()) return;
		const prevMap = knownJudgeRects.get(container);
		if (!prevMap) return;
		for (const card of Array.from(container.children || [])) {
			if (card.classList?.contains("removing")) continue;
			const oldRect = prevMap.get(card);
			const newRect = localRect(card);
			if (!oldRect || !newRect) continue;
			const dx = oldRect.left - newRect.left;
			const dy = oldRect.top - newRect.top;
			if (Math.hypot(dx, dy) < 1) continue;
			if (typeof card.animate === "function") {
				card.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "translate(0px,0px)" }], {
					duration: nativeJudgeMotion.queueSlideMs,
					easing: "linear",
					fill: "none",
				});
			}
		}
	}

	function decorateJudgeZone(player) {
		const container = player?.node?.judges;
		if (!container) return;
		observeJudgeZone(player);
		const cards = Array.from(container.children || []).filter(node => !node.classList?.contains("removing"));
		const isSelf = player === game.me;
		const hasQueue = cards.length > 1;
		const activeNodes = new Set();

		cards.forEach((card, index) => {
			const cardName = resolveJudgeCardName(card);
			const info = resolveOriginalJudgeIcon(cardName, isSelf);
			const judgeEl = card.querySelector?.(".judge-mark > .judge");
			if (info && judgeEl) {
				card.classList?.add("hh-judge-original");
				judgeEl.style.backgroundImage = `url("${assetUrl(info.icon)}")`;
				judgeEl.innerText = "";
				judgeEl.style.fontSize = "0px";
				if (judgeEl.parentElement?.children?.[0]) {
					judgeEl.parentElement.children[0].style.background = "none";
					judgeEl.parentElement.children[0].style.display = "none";
				}
			}

			const isHead = index === 0;
			card.classList?.toggle("hh-judge-queue-head", hasQueue && isHead);
			card.classList?.toggle("hh-judge-queue-wait", hasQueue && !isHead);
			if (hasQueue) ensureArrow(card, isHead);
			else clearArrow(card);

			const isWaiting = card.classList?.contains("hh-judge-waiting");
			if (info?.spine && !isWaiting && spineEnabled() && card.isConnected !== false) {
				activeNodes.add(card);
				const existing = loopSpines.get(card);
				const specKey = `${info.spine}:play`;
				if (!existing || existing.specKey !== specKey) {
					startSpine(specKey, judgeEl || card, {
						loop: true,
						yAdjust: info.yAdjust,
						loopNode: card,
						scaleFromRect: rect => rect.width / nativeJudgeMotion.iconBaseSize,
					});
				}
			} else if (loopSpines.has(card)) {
				stopSpineInstance(loopSpines.get(card));
			}
		});

		for (const [node, instance] of [...loopSpines.entries()]) {
			if (node.parentNode === container && !activeNodes.has(node)) {
				stopSpineInstance(instance);
			}
		}
		snapshotJudgeRects(player);
	}

	// ==================== Phase Judge Pop-Out & Result Spine ====================

	function attachStatusStamp(cardNode, statusIndex) {
		if (!cardNode) return;
		const doc = cardNode.ownerDocument || env.document;
		if (!doc) return;
		let stamp = cardNode.querySelector?.(".hh-judge-status-stamp");
		if (!stamp) {
			stamp = doc.createElement("div");
			stamp.className = "hh-judge-status-stamp";
			cardNode.appendChild(stamp);
		}
		stamp.style.backgroundImage = `url("${assetUrl(`judge_status_${statusIndex}.png`)}")`;
		stamp.dataset.status = String(statusIndex);
	}

	function clearStatusStamp(cardNode) {
		cardNode?.querySelector?.(".hh-judge-status-stamp")?.remove();
	}

	// ==================== Public Controller API ====================

	const controller = {
		get enabled() {
			return enabled();
		},
		get activeCount() {
			return activeFlights.size;
		},
		get activeSpineCount() {
			return activeSpines.size;
		},

		prepareClone() {
			return false;
		},

		handlesMoveDelete(clone, player) {
			if (!enabled() || !clone || clone.parentNode !== ui.arena) return false;
			const current = _status.event;
			if (current?.name !== "addJudge" && !current?.getParent?.("addJudge", true, true)) return false;
			if (clone._hhClearTimer) {
				env.clearTimer(clone._hhClearTimer);
				clone._hhClearTimer = null;
			}
			const existing = heldClones.get(clone);
			if (existing != null) env.clearTimer(existing);
			const safetyTimer = env.setTimer(() => consumeHeldClone(clone), 120);
			heldClones.set(clone, safetyTimer);
			return true;
		},

		show(clone) {
			const state = states.get(clone);
			if (!state) return false;
			if (state.shown || state.finished) return true;
			state.shown = true;
			try {
				Object.assign(clone.style, {
					left: "0px",
					top: "0px",
					margin: "0px",
					transformOrigin: "0 0",
					transition: "none",
					animation: "none",
					opacity: "1",
					pointerEvents: "none",
					zIndex: "100",
				});
				ui.arena.appendChild(clone);
				const arenaBox = localRect(ui.arena) || {
					left: 0,
					top: 0,
					width: ui.arena.offsetWidth || 1280,
					height: ui.arena.offsetHeight || 720,
				};
				state.width = clone.offsetWidth || nativeJudgeMotion.cardWidth;
				state.height = clone.offsetHeight || nativeJudgeMotion.cardHeight;
				if (!state.target || !state.width || !state.height) {
					finishFlight(state);
					return true;
				}
				state.plan = judgeEntryPlan(state.originRect, arenaBox, state.width, state.height, state.target === game.me);
				state.pose = state.plan.initial;
				clone.style.transform = judgePoseTransform(state.pose);
				tweenFlight(state, state.plan.popup, state.plan.popMs, true, () => shrinkFlight(state));
			} catch {
				finishFlight(state);
			}
			return true;
		},

		placed(VCard, cards, player) {
			if (!player) return false;
			const cardList = Array.isArray(cards) ? cards : cards ? [cards] : [];
			const cardName = VCard?.name || cardList[0]?.name || "";
			const newJudgeNode = findMatchingJudgeNode(player, cardList[0], cardName);
			decorateJudgeZone(player);
			if (!enabled()) return false;

			const current = _status.event;
			const tableSource = cardList.find(c => c?.clone?.parentNode === ui.arena);
			const tableClone = tableSource?.clone || null;
			const originRect = tableClone ? localRect(tableClone) : null;
			if (tableClone) {
				consumeHeldClone(tableClone);
				if (tableSource?.clone === tableClone) delete tableSource.clone;
			}

			const existing = cardList.map(c => sources.get(c)).find(s => s && !s.finished);
			if (existing) finishFlight(existing);

			const source = cardList[0] || (typeof game.createCard === "function" ? game.createCard(cardName, VCard?.suit || "none", VCard?.number || 0) : null);
			if (!source || typeof source.copy !== "function") return false;
			const clone = source.copy("thrown", false);
			clone.classList?.remove?.("hh-stack-card", "hh-stack-removing", "invalided");
			const state = prepareFlightState(source, clone, cardName, player, current, originRect);
			if (newJudgeNode) {
				state.judgeNode = newJudgeNode;
				newJudgeNode.classList?.add("hh-judge-waiting");
				decorateJudgeZone(player);
			}
			return controller.show(clone);
		},

		decorateJudgeZone(player) {
			decorateJudgeZone(player);
		},

		playPhaseJudge(player, card, thrownNode) {
			if (!enabled() || !player || !thrownNode) return false;
			const markNode = findMatchingJudgeNode(player, card, resolveJudgeCardName(card));
			const startRect = localRect(judgeMarkIcon(markNode) || markNode || player);
			if (!startRect) return false;

			attachStatusStamp(thrownNode, 0);
			const current = _status.event;
			const delayEv = current?.name === "executeDelayCardEffect" ? current : current?.getParent?.("executeDelayCardEffect", true, true);
			if (delayEv && !delayEv._hhJudgeStatusHooked) {
				delayEv._hhJudgeStatusHooked = true;
				delayEv.pushHandler?.((ev, opt) => {
					if (opt?.state === "end" && ev.cancelled) {
						attachStatusStamp(thrownNode, 2);
					}
				});
			}

			const phaseState = { anim: null, cancelled: false };
			activePhases.add(phaseState);
			const startPop = () => {
				if (phaseState.cancelled || thrownNode.isConnected === false) {
					activePhases.delete(phaseState);
					return;
				}
				if (thrownNode.tx == null) {
					globalThis.decadeUI?.layoutDiscard?.();
				}
				const width = thrownNode.offsetWidth || nativeJudgeMotion.cardWidth;
				const height = thrownNode.offsetHeight || nativeJudgeMotion.cardHeight;
				let endPose;
				if (thrownNode.tx != null && thrownNode.ty != null) {
					const scaleMatch = String(thrownNode.style?.transform || "").match(/scale\(([^)]+)\)/);
					const scale = scaleMatch ? Number(scaleMatch[1]) || nativeStackMotion.stackScale : nativeStackMotion.stackScale;
					endPose = { x: thrownNode.tx, y: thrownNode.ty, scale };
				} else {
					const endRect = localRect(thrownNode);
					if (!endRect) {
						activePhases.delete(phaseState);
						return;
					}
					const scale = endRect.width / width;
					endPose = {
						x: endRect.left + (endRect.width - width) / 2,
						y: endRect.top + (endRect.height - height) / 2,
						scale,
					};
				}
				if (typeof thrownNode.animate !== "function") {
					activePhases.delete(phaseState);
					return;
				}
				const prevTransition = thrownNode.style.transition;
				thrownNode.style.transition = "none";
				const anim = thrownNode.animate(judgePhasePopFrames(startRect, endPose, width, height), {
					duration: nativeJudgeMotion.phasePopMs,
					easing: "linear",
					fill: "none",
				});
				phaseState.anim = anim;
				const finishPop = () => {
					activePhases.delete(phaseState);
					if (thrownNode.style.transition === "none") thrownNode.style.transition = prevTransition || "";
				};
				anim.onfinish = anim.oncancel = finishPop;
			};
			env.requestFrame(() => {
				if (phaseState.cancelled) {
					activePhases.delete(phaseState);
					return;
				}
				if (thrownNode.tx != null) startPop();
				else env.setTimer(startPop, 0);
			});
			return true;
		},

		playJudgePending(cardNode) {
			if (!cardNode) return false;
			attachStatusStamp(cardNode, 0);
			return true;
		},

		playJudgeResult(cardNode, effective) {
			if (!cardNode) return false;
			clearStatusStamp(cardNode);
			if (!spineEnabled()) return false;
			const specKey = effective ? "panding:play" : "panding:play2";
			startSpine(specKey, cardNode, {
				loop: false,
				holdLastFrame: true,
				fadeDelayMs: nativeJudgeMotion.pandingFadeDelayMs,
				fadeMs: nativeJudgeMotion.pandingFadeMs,
				totalMs: nativeJudgeMotion.pandingFadeDelayMs + nativeJudgeMotion.pandingFadeMs,
				scaleFromRect: rect => rect.width / nativeJudgeMotion.cardWidth,
			});
			return true;
		},

		playEquipSaoGuang(player, skillOrCardName) {
			if (!spineEnabled() || !player?.node?.equips || !skillOrCardName) return false;
			const equips = Array.from(player.node.equips.children || []);
			const targetStrip = equips.find(card => {
				if (!card || card.classList?.contains("emptyequip") || card.classList?.contains("feichu")) return false;
				if (card.name === skillOrCardName) return true;
				const cardInfo = lib.card?.[card.name];
				const skills = Array.isArray(cardInfo?.skills) ? cardInfo.skills : [];
				if (skills.includes(skillOrCardName)) return true;
				const viewName = card[card.cardSymbol]?.name;
				return viewName === skillOrCardName || (lib.card?.[viewName]?.skills || []).includes(skillOrCardName);
			});
			if (!targetStrip) return false;
			const isHalf = targetStrip.classList?.contains("hh-equip-half") || (player.node.equips.offsetWidth > 0 && targetStrip.offsetWidth > 0 && targetStrip.offsetWidth <= player.node.equips.offsetWidth * 0.55);
			const specKey = isHalf ? "saoguang:play2" : "saoguang:play";
			startSpine(specKey, targetStrip, {
				loop: false,
				scaleFromRect: rect => rect.width / (isHalf ? 73 : 146),
			});
			return true;
		},

		clear() {
			for (const clone of [...heldClones.keys()]) consumeHeldClone(clone);
			for (const state of [...activeFlights]) finishFlight(state);
			for (const p of activePhases) {
				p.cancelled = true;
				p.anim?.cancel?.();
			}
			activePhases.clear();
			stopAllSpines();
		},
	};

	env.document?.addEventListener?.("visibilitychange", () => {
		if (env.document.hidden) stopAllSpines();
		else for (const p of game.players || []) decorateJudgeZone(p);
	});
	(lib.onover ||= []).push(() => controller.clear());
	(lib.arenaReady ||= []).push(() => {
		for (const p of game.players || []) decorateJudgeZone(p);
	});
	for (const p of game.players || []) decorateJudgeZone(p);

	game.hhJudgeMotion = controller;
	return controller;
}
