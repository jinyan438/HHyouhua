// 2025 PinDianWindow (ags) & PinDianMultiWindow (ogs) + FX_eff_yingmeiying Spine 4 animation.
import { decodeKillCombo, KillComboRenderer, loadSpine4Runtime, readSpine4Asset, loadSpine4Image } from "../effects/killCombo.js";
import { NATIVE_CARD, stripHtml, computeSkillWindowMetrics, resolveSkillWindowTitle, createCardSlotNode, createGeneralBadgeNode, applySkillWindowMetricsToElement, scaleCardNode, mountSkillWindowChrome, syncShowButtonMetrics, unmountSkillWindowChrome } from "./sourceSkillWindowCore.js";

export const PINDIAN_SPINE_ACTIONS = Object.freeze({
	win: { name: "FX_eff_yingmeiying", action: "play" },
	lose: { name: "FX_eff_yingmeiying", action: "play2" },
});

function formatCardPoint(num) {
	const n = Number(num);
	if (!Number.isFinite(n) || n <= 0) return "";
	if (n === 1) return "A";
	if (n === 11) return "J";
	if (n === 12) return "Q";
	if (n === 13) return "K";
	return String(n);
}

export function createSourcePindianController(context, environment = {}) {
	const { lib, game, ui, get, _status } = context;
	const env = {
		document: globalThis.document,
		loadSpine: loadSpine4Runtime,
		readText: url => readSpine4Asset(url, false),
		readBinary: url => readSpine4Asset(url, true),
		loadImage: loadSpine4Image,
		createRenderer: canvas => new KillComboRenderer(canvas),
		now: () => performance.now(),
		requestFrame: fn => requestAnimationFrame(fn),
		cancelFrame: id => cancelAnimationFrame(id),
		setTimer: (fn, ms) => setTimeout(fn, ms),
		clearTimer: id => clearTimeout(id),
		...environment,
	};

	const spineFolder = `${lib?.assetURL || ""}extension/HH优化/assets/move-dialog/pindian-result/`;
	const modelCache = new Map();
	const modelPending = new Map();
	let renderer = null;
	let spineCanvas = null;
	let activeSession = null;

	function ensureRenderer() {
		if (renderer && spineCanvas) return renderer;
		if (!env.document) return null;
		spineCanvas = env.document.createElement("canvas");
		spineCanvas.className = "hh-skill2025-pindian-canvas";
		Object.assign(spineCanvas.style, {
			position: "absolute",
			inset: "0",
			width: "100%",
			height: "100%",
			pointerEvents: "none",
			zIndex: "40",
		});
		spineCanvas.addEventListener("webglcontextlost", e => {
			e.preventDefault();
			modelCache.clear();
			renderer = null;
		});
		try {
			renderer = env.createRenderer(spineCanvas);
		} catch {
			renderer = null;
		}
		return renderer;
	}

	async function preloadSpine(kind) {
		if (modelCache.has(kind)) return modelCache.get(kind);
		if (modelPending.has(kind)) return modelPending.get(kind);
		const job = (async () => {
			const owner = ensureRenderer();
			if (!owner) return null;
			const spec = PINDIAN_SPINE_ACTIONS[kind];
			const [spine, atlasText, skelBytes, pngImg] = await Promise.all([env.loadSpine(), env.readText(`${spineFolder}${spec.name}.atlas.txt`), env.readBinary(`${spineFolder}${spec.name}.skel`), env.loadImage(`${spineFolder}${spec.name}.png`)]);
			const model = decodeKillCombo(spine, spec, atlasText, skelBytes, {
				[`${spec.name}.png`]: pngImg,
			});
			if (owner !== renderer) return null;
			owner.upload(model);
			modelCache.set(kind, model);
			return model;
		})();
		modelPending.set(kind, job);
		try {
			return await job;
		} finally {
			modelPending.delete(kind);
		}
	}

	function closeActive() {
		if (!activeSession) return;
		const s = activeSession;
		activeSession = null;
		for (const t of s.timers) env.clearTimer(t);
		if (s.frameId !== null) env.cancelFrame(s.frameId);
		s.resize?.disconnect();
		s.view?.removeEventListener("resize", s.layout);
		spineCanvas?.remove();
		unmountSkillWindowChrome(s.dialog);
		s.dialog.remove();
	}

	function createParticipantItem(doc, owner, card, { isSource = false } = {}) {
		const wrap = doc.createElement("div");
		wrap.className = `hh-skill2025-pindian-item ${isSource ? "is-source" : "is-target"}`;

		const pointEl = doc.createElement("div");
		pointEl.className = "hh-skill2025-pindian-point";
		const num = get?.number ? get.number(card, owner) : card?.number;
		const ptStr = formatCardPoint(num);
		pointEl.textContent = ptStr ? `点数：${ptStr}` : "";

		const slotEl = createCardSlotNode(doc, "");
		slotEl.classList.add("hh-skill2025-pindian-slot");

		const flipperEl = doc.createElement("div");
		flipperEl.className = "hh-skill2025-pindian-flipper is-facedown";

		const backEl = doc.createElement("div");
		backEl.className = "hh-skill2025-pindian-card-back";

		let cardEl = null;
		if (card) {
			if (typeof card.copy === "function") {
				cardEl = card.copy("thrown");
				cardEl.classList.remove("thrown", "removing");
			} else if (typeof ui?.create?.button === "function") {
				cardEl = ui.create.button(card, "card", undefined, true);
			}
		}
		if (!cardEl) {
			cardEl = doc.createElement("div");
			cardEl.className = "card hh-original-card";
		}
		cardEl.classList.add("hh-skill2025-pindian-card", "is-flipping");
		flipperEl.append(backEl, cardEl);

		const badgeEl = owner ? createGeneralBadgeNode(doc, owner, { lib, get }) : null;
		if (badgeEl) badgeEl.classList.add("is-pindian-badge");

		const resultStamp = doc.createElement("div");
		resultStamp.className = "hh-skill2025-pindian-stamp";
		resultStamp.hidden = true;

		wrap.append(pointEl, slotEl, flipperEl);
		if (badgeEl) wrap.appendChild(badgeEl);
		wrap.appendChild(resultStamp);

		return {
			owner,
			card,
			num: Number(num) || 0,
			wrap,
			pointEl,
			slotEl,
			flipperEl,
			backEl,
			cardEl,
			badgeEl,
			resultStamp,
		};
	}

	function playEffectOnSource(session, won) {
		if (!session || session !== activeSession || session.resultPlayed) return;
		session.resultPlayed = true;
		const kind = won ? "win" : "lose";
		const stamp = session.sourceItem.resultStamp;
		stamp.dataset.outcome = kind;
		stamp.textContent = won ? "拼点赢" : "拼点没赢";

		if (lib?.config?.animation === false) {
			stamp.hidden = false;
			return;
		}

		preloadSpine(kind)
			.then(base => {
				if (activeSession !== session) return;
				if (!base || !renderer || !spineCanvas) {
					stamp.hidden = false;
					return;
				}
				session.dialog.appendChild(spineCanvas);
				const instance = {
					...base,
					skeleton: new base.spine.Skeleton(base.data),
				};
				const startAt = env.now();
				const durationSec = base.animation.duration || 1.2;

				const step = now => {
					if (activeSession !== session) return;
					const elapsed = Math.max(0, (now - startAt) / 1000);
					if (elapsed >= durationSec) {
						renderer?.gl?.clear(renderer.gl.COLOR_BUFFER_BIT);
						session.frameId = null;
						return;
					}
					const dialogRect = spineCanvas.getBoundingClientRect?.();
					const cardRect = session.sourceItem.slotEl.getBoundingClientRect?.();
					if (dialogRect?.width > 0 && cardRect?.width > 0) {
						const x = cardRect.left - dialogRect.left + cardRect.width / 2;
						const y = cardRect.top - dialogRect.top + cardRect.height / 2;
						const scale = cardRect.width / NATIVE_CARD.width;
						try {
							renderer.draw(instance, elapsed, { x, y, scale, clear: true });
						} catch {
							stamp.hidden = false;
							session.frameId = null;
							return;
						}
					}
					session.frameId = env.requestFrame(step);
				};
				session.frameId = env.requestFrame(step);
			})
			.catch(() => {
				if (activeSession === session) stamp.hidden = false;
			});
	}

	function openCompare(initiator, card1, targets, cards, compareEvent = _status?.event) {
		if (!ui?.arena || game?.chess) return false;
		const doc = ui.arena.ownerDocument;
		const view = doc?.defaultView;
		if (!doc || !view) return false;

		const parentCompare = compareEvent?.name === "chooseToCompare" || compareEvent?.name === "chooseToCompareEffect" || compareEvent?.name === "chooseToCompareMultiple" ? compareEvent : compareEvent?.getParent?.("chooseToCompare", true) || compareEvent?.getParent?.("chooseToCompareMultiple", true) || compareEvent;

		const isMultiLoop = parentCompare?.name === "chooseToCompareMultiple" && Array.isArray(parentCompare.targets) && parentCompare.targets.length > 1;

		// Reuse existing window across sequential targets in chooseToCompareMultiple!
		if (activeSession && isMultiLoop && activeSession.ownerEvent === parentCompare) {
			const idx = parentCompare.targets.indexOf(targets[0]);
			if (idx >= 0 && activeSession.targetItems[idx]) {
				const item = activeSession.targetItems[idx];
				item.flipperEl.classList.remove("is-facedown");
				item.flipperEl.classList.add("is-revealed");
				item.cardEl.classList.remove("is-flipping");
				if (activeSession.frameId !== null) env.cancelFrame(activeSession.frameId);
				renderer?.gl?.clear(renderer.gl.COLOR_BUFFER_BIT);
				activeSession.sourceItem.resultStamp.hidden = true;
				activeSession.resultPlayed = false;
				scheduleAutoResult(activeSession, parentCompare, targets[0], cards[0]);
				return true;
			}
		}

		closeActive();

		const allTargets = isMultiLoop ? parentCompare.targets.slice() : targets.slice();
		const allCards = isMultiLoop && Array.isArray(parentCompare.cardlist) ? parentCompare.cardlist.slice() : cards.slice();
		const isMulti = allTargets.length > 1;

		const dialog = doc.createElement("div");
		dialog.className = `dialog hh-skill2025-pindian ${isMulti ? "is-multi" : "is-dual"}`;

		const rawTitle = resolveSkillWindowTitle(parentCompare, dialog, { get, lib });
		const title = rawTitle && rawTitle !== "选择" ? rawTitle : "拼点";
		const chrome = mountSkillWindowChrome(dialog, {
			ui,
			_status,
			title,
			desc: "",
			needHideWindow: true,
		});

		const sourceItem = createParticipantItem(doc, initiator, card1, { isSource: true });
		chrome.stage.appendChild(sourceItem.wrap);

		let dividerEl = null;
		if (isMulti) {
			dividerEl = doc.createElement("div");
			dividerEl.className = "hh-skill2025-pindian-divider";
			chrome.stage.appendChild(dividerEl);
		}

		const targetItems = allTargets.map((t, i) => {
			const c = allCards[i];
			const item = createParticipantItem(doc, t === initiator && parentCompare?.compareWithCardPile ? null : t, c, {
				isSource: false,
			});
			if (t === initiator && parentCompare?.compareWithCardPile) {
				const pileLabel = doc.createElement("div");
				pileLabel.className = "hh-skill2025-pindian-pile-tag";
				pileLabel.textContent = "牌堆";
				item.wrap.appendChild(pileLabel);
			}
			chrome.stage.appendChild(item.wrap);
			return item;
		});

		const session = {
			ownerEvent: parentCompare,
			dialog,
			chrome,
			sourceItem,
			dividerEl,
			targetItems,
			isMulti,
			timers: [],
			frameId: null,
			resultPlayed: false,
			resize: null,
			view,
			layout: null,
		};

		const layout = () => {
			const arenaW = ui.arena.clientWidth || view.innerWidth || 1280;
			const arenaH = ui.arena.clientHeight || view.innerHeight || 720;

			// Dual: 2 cards with 160px center gap; Multi (kZt): source + divider + N targets (step 146)
			const designW = isMulti ? 347 + targetItems.length * 146 + 40 : 520;
			const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
				winStyle: 1,
				designContentWidth: designW,
			});
			const u = metrics.unit;
			applySkillWindowMetricsToElement(dialog, metrics, false);
			syncShowButtonMetrics(dialog, metrics);
			dialog.style.setProperty("--hh-sw-pindian-top", `${metrics.panelTop}px`);

			const cardW = Math.round(NATIVE_CARD.width * u);
			const cardH = Math.round(NATIVE_CARD.height * u);
			const cardY = Math.round(148 * u);

			const placeItem = (item, x) => {
				Object.assign(item.wrap.style, {
					left: `${Math.round(x)}px`,
					top: `${cardY}px`,
					width: `${cardW}px`,
					height: `${cardH}px`,
				});
				Object.assign(item.slotEl.style, {
					left: "0px",
					top: "0px",
					width: `${cardW}px`,
					height: `${cardH}px`,
				});
				Object.assign(item.flipperEl.style, {
					left: "0px",
					top: "0px",
					width: `${cardW}px`,
					height: `${cardH}px`,
				});
				Object.assign(item.backEl.style, {
					left: "0px",
					top: "0px",
					width: `${cardW}px`,
					height: `${cardH}px`,
				});
				scaleCardNode(item.cardEl, u);
				Object.assign(item.cardEl.style, {
					position: "absolute",
					left: "0px",
					top: "0px",
					margin: "0px",
				});
			};

			if (!isMulti) {
				const gap = 174 * u;
				const totalW = cardW * 2 + gap;
				const leftX = (arenaW - totalW) / 2;
				placeItem(sourceItem, leftX);
				if (targetItems[0]) placeItem(targetItems[0], leftX + cardW + gap);
			} else {
				const step = 146 * u;
				const totalW = cardW + 170 * u + (targetItems.length - 1) * step + cardW;
				const leftX = (arenaW - totalW) / 2;
				placeItem(sourceItem, leftX);
				if (dividerEl) {
					Object.assign(dividerEl.style, {
						left: `${Math.round(leftX + cardW + 84 * u)}px`,
						top: `${Math.round(cardY - 20 * u)}px`,
						width: `${Math.max(1, Math.round(2 * u))}px`,
						height: `${Math.round(215 * u)}px`,
					});
				}
				const targetStartX = leftX + cardW + 170 * u;
				targetItems.forEach((tItem, idx) => {
					placeItem(tItem, targetStartX + idx * step);
				});
			}
		};

		session.layout = layout;
		ui.arena.appendChild(dialog);
		layout();

		// Flip reveal timing (source 160ms, targets staggered 320ms+)
		session.timers.push(
			env.setTimer(() => {
				sourceItem.flipperEl.classList.remove("is-facedown");
				sourceItem.flipperEl.classList.add("is-revealed");
				sourceItem.cardEl.classList.remove("is-flipping");
			}, 160)
		);
		targetItems.forEach((item, idx) => {
			if (!isMultiLoop || idx === 0) {
				session.timers.push(
					env.setTimer(
						() => {
							item.flipperEl.classList.remove("is-facedown");
							item.flipperEl.classList.add("is-revealed");
							item.cardEl.classList.remove("is-flipping");
						},
						320 + idx * 160
					)
				);
			}
		});

		const resize = view.ResizeObserver ? new view.ResizeObserver(layout) : null;
		resize?.observe(ui.arena);
		view.addEventListener("resize", layout);
		session.resize = resize;

		activeSession = session;
		scheduleAutoResult(session, parentCompare, targets[0], cards[0]);

		// Keep the window while compare skills await input; discard aborted sessions.
		const watchdog = () => {
			if (activeSession !== session) return;
			const seen = new Set();
			for (let cur = _status?.event; cur && !seen.has(cur); cur = cur.getParent?.() || cur.parent) {
				seen.add(cur);
				if (cur === session.ownerEvent && !cur.finished) {
					session.timers.push(env.setTimer(watchdog, 5000));
					return;
				}
			}
			closeActive();
		};
		session.timers.push(env.setTimer(watchdog, isMulti ? 12000 : 6500));

		return true;
	}

	function scheduleAutoResult(session, parentCompare, curTarget, curTargetCard) {
		const generation = (session.resultGeneration = (session.resultGeneration || 0) + 1);
		const poll = () => {
			if (activeSession !== session || session.resultPlayed || generation !== session.resultGeneration) return;
			let won = null;
			let n1 = parentCompare?.num1 ?? session.sourceItem.num;
			let n2 = parentCompare?.num2 ?? (get?.number ? get.number(curTargetCard, curTarget) : curTargetCard?.number);
			if (parentCompare?.name === "chooseToCompareMultiple") {
				const index = parentCompare.targets?.indexOf(curTarget) ?? 0;
				n1 = parentCompare.result?.num1?.[index];
				n2 = parentCompare.result?.num2?.[index];
				if (Number.isFinite(n1) && Number.isFinite(n2)) {
					won = parentCompare.forceWinner ? parentCompare.forceWinner === session.sourceItem.owner : n1 > n2;
				}
			} else if (parentCompare?.name === "chooseToCompareMeanwhile") {
				if (parentCompare.str !== undefined) won = (parentCompare.forceWinner || parentCompare.result?.winner) === session.sourceItem.owner;
			} else if (typeof parentCompare?.result?.bool === "boolean") {
				won = parentCompare.result.bool;
			} else if (!["chooseToCompare", "chooseToCompareEffect"].includes(parentCompare?.name)) {
				if (Number(n1) > 0 && Number(n2) > 0) won = Number(n1) > Number(n2);
			}
			if (typeof won === "boolean") {
				const targetIndex = session.targetItems.findIndex(item => item.owner === curTarget);
				for (const [item, value] of [
					[session.sourceItem, n1],
					[session.targetItems[targetIndex], n2],
				]) {
					if (item && Number.isFinite(Number(value))) item.pointEl.textContent = `点数：${formatCardPoint(value)}`;
				}
				playEffectOnSource(session, won);
			} else {
				session.timers.push(env.setTimer(poll, 50));
			}
		};
		session.timers.push(env.setTimer(poll, 950));
	}

	function hookClear() {
		if (!ui || ui._hhPindianClearHooked) return;
		const origClear = ui.clear;
		if (typeof origClear === "function") {
			ui.clear = function () {
				if (activeSession) {
					const ev = _status?.event;
					const inMultiMiddle = activeSession.ownerEvent?.name === "chooseToCompareMultiple" && ev === activeSession.ownerEvent && typeof ev.iiwhile === "number" && Array.isArray(ev.targets) && ev.iiwhile + 1 < ev.targets.length;
					if (!inMultiMiddle) {
						closeActive();
					}
				}
				return origClear.apply(this, arguments);
			};
			ui._hhPindianClearHooked = true;
		}
	}

	hookClear();
	lib?.arenaReady?.push?.(() => {
		preloadSpine("win").catch(() => {});
		preloadSpine("lose").catch(() => {});
	});
	lib?.onover?.push?.(() => closeActive());

	return {
		openCompare,
		closeActive,
		preloadSpine,
		get active() {
			return Boolean(activeSession);
		},
		get activeDialog() {
			return activeSession?.dialog || null;
		},
	};
}

export function setupSourcePindianWindow(context, environment = {}) {
	return (context.game.hhPindianWindow ||= createSourcePindianController(context, environment));
}
