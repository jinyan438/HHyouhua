// 2025 SelectCardWindow (xSs: choosePlayerCard/discardPlayerCard/gainPlayerCard)
// and SwapCardWindow (ZSs: moveCard field transfer).
import {
	NATIVE_CARD,
	WIN_STYLES,
	EQUIP_SLOT_NAMES,
	JUDGE_SLOT_NAMES,
	stripHtml,
	computeSkillWindowMetrics,
	resolveSkillWindowTitle,
	resolveSkillWindowDesc,
	resolveSkillWindowPlayerName,
	createAreaTitleNode,
	createCardSlotNode,
	getEquipmentSlotIndex,
	getJudgeSlotIndex,
	applySkillWindowMetricsToElement,
	scaleCardNode,
	mountSkillWindowChrome,
	syncShowButtonMetrics,
	unmountSkillWindowChrome,
} from "./sourceSkillWindowCore.js";

const states = new WeakMap();
const PLAYER_CARD_EVENTS = new Set(["choosePlayerCard", "discardPlayerCard", "gainPlayerCard"]);

const DESIGN_AREA_OFFSET = 54; // 44px yxt + 10px gap (xSs: equipCardTxt.x + 44 + 10)
const DESIGN_SLOT_STEP = 135; // xSs: 135px step (126px card + 9px gap)
const DESIGN_SWAP_STEP = 139; // ZSs: 126px card + 13px gap
const DESIGN_HAND_GAP = 5;
const DESIGN_ZONE_GAP = 35;
const DESIGN_SWAP_JUDGE_DX = 15;

function parsePlayerCardZones(dialog) {
	const children = Array.from(dialog?.content?.children || []);
	const zones = { h: null, e: null, j: null, others: [] };
	let pendingZone = null;

	for (const child of children) {
		const text = stripHtml(child.textContent || "");
		if (!child.classList?.contains("buttons")) {
			if (text === "手牌区" || text === "手牌") pendingZone = "h";
			else if (text === "装备区" || text === "装备") pendingZone = "e";
			else if (text === "判定区" || text === "判定") pendingZone = "j";
			continue;
		}
		const buttons = Array.from(child.children).filter(n => n.classList?.contains("button"));
		if (pendingZone && !zones[pendingZone]) {
			zones[pendingZone] = { container: child, buttons };
			pendingZone = null;
		} else {
			zones.others.push({ container: child, buttons });
		}
	}
	if (!zones.h && !zones.e && !zones.j && zones.others.length === 1) {
		zones.h = zones.others.pop();
	}
	return zones;
}

function assignSlotIndices(buttons, slotNames, resolver, { get } = {}) {
	const slotLabels = slotNames.slice();
	const used = new Set();
	const assignments = new Map();

	const pendingFallback = [];
	for (const btn of buttons) {
		const card = btn.link;
		const preferred = resolver(card, { get });
		if (preferred >= 0 && preferred < slotLabels.length && !used.has(preferred)) {
			used.add(preferred);
			assignments.set(btn, preferred);
		} else {
			pendingFallback.push(btn);
		}
	}

	for (const btn of pendingFallback) {
		let free = -1;
		for (let i = 0; i < slotLabels.length; i++) {
			if (!used.has(i)) {
				free = i;
				break;
			}
		}
		if (free === -1) {
			free = slotLabels.length;
			const card = btn.link;
			const rawName = stripHtml(get?.translation?.(card?.viewAs || card?.name || "") || "");
			slotLabels.push(rawName.slice(0, 4) || "");
		}
		used.add(free);
		assignments.set(btn, free);
	}

	return { slotLabels, assignments };
}

export function isMoveCardButtonEvent(event, dialog) {
	if (!event || event.name !== "chooseButton" || event.dialog !== dialog) return false;
	if (event.targets0 && event.targets1) return true;
	const parent = event.getParent?.() || event.parent;
	return parent?.name === "moveCard" && Array.isArray(parent.result?.targets) && parent.result.targets.length === 2;
}

export function decorateSourcePlayerCardDialog(dialog, event, context = {}) {
	const { ui, get, lib, game, _status } = context;
	if (!PLAYER_CARD_EVENTS.has(event?.name) || event.dialog !== dialog) return false;
	if (states.has(dialog)) {
		states.get(dialog).layout();
		return true;
	}

	const zones = parsePlayerCardZones(dialog);
	if ((!zones.h && !zones.e && !zones.j) || zones.others.length > 0) return false;

	const doc = dialog.ownerDocument;
	const view = doc?.defaultView;
	if (!doc || !view) return false;

	dialog.classList.add("hh-skill2025-zone-dialog");
	const title = resolveSkillWindowTitle(event, dialog, { get, lib });
	const desc = resolveSkillWindowDesc(event, dialog, { get, lib, game, isSelf: true });
	const chrome = mountSkillWindowChrome(dialog, {
		ui,
		_status,
		title,
		desc,
		needHideWindow: true,
	});

	for (const child of Array.from(dialog.content.children)) {
		child.classList.add("hh-zone-original");
	}

	const handMeta = zones.h
		? {
				...zones.h,
				titleNode: createAreaTitleNode(doc, "手牌区"),
			}
		: null;
	let currentUnit = 1;
	let handLayoutState = { baseLefts: [], maxTrackW: 0, cardW: 0, overlap: false };
	const restoreHandLefts = () => {
		if (!handMeta) return;
		handMeta.buttons.forEach((btn, idx) => {
			if (handLayoutState.baseLefts[idx] !== undefined) {
				btn.style.left = `${handLayoutState.baseLefts[idx]}px`;
			}
			btn.style.zIndex = String(idx + 2);
		});
	};
	const spreadHandFrom = idx => {
		if (!handMeta || !handLayoutState.overlap) return;
		const btns = handMeta.buttons;
		const n = btns.length;
		if (idx < 0 || idx >= n - 1) return;
		const { baseLefts, maxTrackW, cardW } = handLayoutState;
		const exposedLeft = baseLefts[idx] + cardW + 3 * currentUnit;
		const remainingCount = n - 1 - idx;
		const remainingTrack = Math.max(cardW, maxTrackW - exposedLeft);
		const remStep = remainingCount <= 1
			? 0
			: Math.max(0, Math.min((NATIVE_CARD.width + DESIGN_HAND_GAP) * currentUnit, (remainingTrack - cardW) / (remainingCount - 1)));
		for (let j = 0; j < n; j++) {
			if (j <= idx) {
				btns[j].style.left = `${baseLefts[j]}px`;
			} else {
				btns[j].style.left = `${Math.round(exposedLeft + (j - idx - 1) * remStep)}px`;
			}
		}
	};

	if (handMeta) {
		handMeta.container.classList.add("hh-zone-buttons", "is-hand");
		chrome.stage.appendChild(handMeta.titleNode);
		handMeta.buttons.forEach((btn, idx) => {
			if (btn.classList.contains("blank") || !btn.link || (!btn.innerHTML.trim() && !btn.style.backgroundImage)) {
				btn.classList.add("hh-skill2025-facedown-btn");
			}
			btn.addEventListener("mouseenter", () => {
				btn.style.zIndex = "30";
				spreadHandFrom(idx);
			});
			btn.addEventListener("mouseleave", () => {
				btn.style.zIndex = String(idx + 2);
			});
		});
		handMeta.container.addEventListener("mouseleave", restoreHandLefts);
	}

	const equipAssign = zones.e
		? assignSlotIndices(zones.e.buttons, EQUIP_SLOT_NAMES, (card, ctx) => getEquipmentSlotIndex(card, ctx), { get })
		: null;
	const equipMeta = zones.e
		? {
				...zones.e,
				...equipAssign,
				titleNode: createAreaTitleNode(doc, "装备区"),
				slots: equipAssign.slotLabels.map(lbl => {
					const s = createCardSlotNode(doc, lbl);
					chrome.stage.appendChild(s);
					return s;
				}),
			}
		: null;
	if (equipMeta) {
		equipMeta.container.classList.add("hh-zone-buttons", "is-equip");
		chrome.stage.appendChild(equipMeta.titleNode);
	}

	const judgeAssign = zones.j
		? assignSlotIndices(zones.j.buttons, JUDGE_SLOT_NAMES, card => getJudgeSlotIndex(card), { get })
		: null;
	const judgeMeta = zones.j
		? {
				...zones.j,
				...judgeAssign,
				titleNode: createAreaTitleNode(doc, "判定区"),
				slots: judgeAssign.slotLabels.map(lbl => {
					const s = createCardSlotNode(doc, lbl);
					chrome.stage.appendChild(s);
					return s;
				}),
			}
		: null;
	if (judgeMeta) {
		judgeMeta.container.classList.add("hh-zone-buttons", "is-judge");
		chrome.stage.appendChild(judgeMeta.titleNode);
	}

	const syncButtonStates = unit => {
		for (const zone of [handMeta, equipMeta, judgeMeta]) {
			if (!zone) continue;
			for (const btn of zone.buttons) {
				scaleCardNode(btn, unit);
				const selectable = btn.classList.contains("selectable") || btn.classList.contains("selected");
				btn.classList.toggle("hh-skill2025-unselectable", !selectable && Boolean(dialog.buttons?.length));
			}
		}
	};

	const layout = () => {
		const arena = ui?.arena || dialog.parentElement;
		const arenaW = arena?.clientWidth || view.innerWidth || 1280;
		const arenaH = arena?.clientHeight || view.innerHeight || 720;

		const handVisibleCols = handMeta ? Math.max(1, Math.min(8, handMeta.buttons.length)) : 0;
		const handDesignW = handMeta
			? DESIGN_AREA_OFFSET + handVisibleCols * NATIVE_CARD.width + Math.max(0, handVisibleCols - 1) * DESIGN_HAND_GAP
			: 0;
		const equipSlotCnt = equipMeta ? equipMeta.slots.length : 0;
		const equipDesignW = equipMeta
			? DESIGN_AREA_OFFSET + (equipSlotCnt - 1) * DESIGN_SLOT_STEP + NATIVE_CARD.width
			: 0;
		const judgeSlotCnt = judgeMeta ? judgeMeta.slots.length : 0;
		const judgeDesignW = judgeMeta
			? DESIGN_AREA_OFFSET + (judgeSlotCnt - 1) * DESIGN_SLOT_STEP + NATIVE_CARD.width
			: 0;

		// Stack equip and judge on narrow portrait screens so cards stay readable.
		const stackEquipJudge = Boolean(equipMeta && judgeMeta && arenaW < arenaH * 0.95);
		const combinedFieldW = stackEquipJudge
			? Math.max(equipDesignW, judgeDesignW)
			: equipDesignW + judgeDesignW + (equipMeta && judgeMeta ? DESIGN_ZONE_GAP : 0);

		const rowsSpec = [];
		if (handMeta) rowsSpec.push(["h"]);
		if (equipMeta && judgeMeta) {
			if (stackEquipJudge) rowsSpec.push(["e"], ["j"]);
			else rowsSpec.push(["e", "j"]);
		} else if (equipMeta) {
			rowsSpec.push(["e"]);
		} else if (judgeMeta) {
			rowsSpec.push(["j"]);
		}

		const rowCount = Math.max(1, rowsSpec.length);
		const winStyle = rowCount === 1 ? 2 : 1;
		const showEx = Boolean(handMeta && equipMeta && judgeMeta) || rowCount >= 3;
		const designContentWidth = Math.max(540, handDesignW, combinedFieldW);
		const designRowGap = 8;
		const designContentHeight = rowCount >= 3 ? rowCount * NATIVE_CARD.height + (rowCount - 1) * designRowGap + 18 : 0;

		const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
			winStyle,
			designContentWidth,
			designContentHeight,
		});
		currentUnit = metrics.unit;
		applySkillWindowMetricsToElement(dialog, metrics, showEx);
		syncShowButtonMetrics(dialog, metrics);

		const spec = WIN_STYLES[winStyle];
		const rowYs =
			rowCount === 1
				? [Math.round(spec.topCardY * currentUnit)]
				: rowCount === 2
					? [Math.round(70 * currentUnit), Math.round(250 * currentUnit)]
					: Array.from({ length: rowCount }, (_, r) => Math.round((68 + r * (NATIVE_CARD.height + designRowGap)) * currentUnit));

		const blockDesignW = Math.max(handDesignW, combinedFieldW);
		const blockLeft = Math.round((arenaW - blockDesignW * currentUnit) / 2);
		const cardW = NATIVE_CARD.width * currentUnit;
		const cardH = NATIVE_CARD.height * currentUnit;

		rowsSpec.forEach((rowKeys, rIdx) => {
			const rowY = rowYs[rIdx];
			let cursorX = blockLeft;

			for (const key of rowKeys) {
				if (key === "h" && handMeta) {
					Object.assign(handMeta.titleNode.style, {
						left: `${Math.round(cursorX)}px`,
						top: `${Math.round(rowY + 5 * currentUnit)}px`,
						width: `${Math.round(44 * currentUnit)}px`,
						height: `${Math.round(160 * currentUnit)}px`,
					});
					const cardsX = Math.round(cursorX + DESIGN_AREA_OFFSET * currentUnit);
					const maxTrackW = (handVisibleCols * NATIVE_CARD.width + Math.max(0, handVisibleCols - 1) * DESIGN_HAND_GAP) * currentUnit;
					const n = handMeta.buttons.length;
					const stepX = n <= 1 ? 0 : n <= 8 ? (NATIVE_CARD.width + DESIGN_HAND_GAP) * currentUnit : (maxTrackW - cardW) / (n - 1);

					Object.assign(handMeta.container.style, {
						position: "absolute",
						left: `${cardsX}px`,
						top: `${rowY}px`,
						width: `${Math.round(Math.max(cardW, maxTrackW))}px`,
						height: `${Math.round(cardH)}px`,
						pointerEvents: n > 8 ? "auto" : "none",
					});
					const baseLefts = [];
					handMeta.buttons.forEach((btn, idx) => {
						const bx = Math.round(idx * stepX);
						baseLefts.push(bx);
						Object.assign(btn.style, {
							position: "absolute",
							left: `${bx}px`,
							top: "0px",
							margin: "0px",
							zIndex: String(idx + 2),
							transition: "left 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 140ms ease, opacity 140ms ease",
						});
					});
					handLayoutState = {
						baseLefts,
						maxTrackW,
						cardW,
						overlap: n > 8,
					};
				} else if (key === "e" && equipMeta) {
					Object.assign(equipMeta.titleNode.style, {
						left: `${Math.round(cursorX)}px`,
						top: `${Math.round(rowY + 5 * currentUnit)}px`,
						width: `${Math.round(44 * currentUnit)}px`,
						height: `${Math.round(160 * currentUnit)}px`,
					});
					const cardsX = Math.round(cursorX + DESIGN_AREA_OFFSET * currentUnit);
					const slotStep = DESIGN_SLOT_STEP * currentUnit;
					equipMeta.slots.forEach((slotNode, sIdx) => {
						Object.assign(slotNode.style, {
							left: `${Math.round(cardsX + sIdx * slotStep)}px`,
							top: `${rowY}px`,
							width: `${Math.round(cardW)}px`,
							height: `${Math.round(cardH)}px`,
						});
					});
					Object.assign(equipMeta.container.style, {
						position: "absolute",
						left: `${cardsX}px`,
						top: `${rowY}px`,
						width: `${Math.round((equipMeta.slots.length - 1) * slotStep + cardW)}px`,
						height: `${Math.round(cardH)}px`,
					});
					for (const btn of equipMeta.buttons) {
						const sIdx = equipMeta.assignments.get(btn) ?? 0;
						Object.assign(btn.style, {
							position: "absolute",
							left: `${Math.round(sIdx * slotStep)}px`,
							top: "0px",
							margin: "0px",
							zIndex: "5",
						});
					}
					cursorX += (equipDesignW + DESIGN_ZONE_GAP) * currentUnit;
				} else if (key === "j" && judgeMeta) {
					Object.assign(judgeMeta.titleNode.style, {
						left: `${Math.round(cursorX)}px`,
						top: `${Math.round(rowY + 5 * currentUnit)}px`,
						width: `${Math.round(44 * currentUnit)}px`,
						height: `${Math.round(160 * currentUnit)}px`,
					});
					const cardsX = Math.round(cursorX + DESIGN_AREA_OFFSET * currentUnit);
					const slotStep = DESIGN_SLOT_STEP * currentUnit;
					judgeMeta.slots.forEach((slotNode, sIdx) => {
						Object.assign(slotNode.style, {
							left: `${Math.round(cardsX + sIdx * slotStep)}px`,
							top: `${rowY}px`,
							width: `${Math.round(cardW)}px`,
							height: `${Math.round(cardH)}px`,
						});
					});
					Object.assign(judgeMeta.container.style, {
						position: "absolute",
						left: `${cardsX}px`,
						top: `${rowY}px`,
						width: `${Math.round((judgeMeta.slots.length - 1) * slotStep + cardW)}px`,
						height: `${Math.round(cardH)}px`,
					});
					for (const btn of judgeMeta.buttons) {
						const sIdx = judgeMeta.assignments.get(btn) ?? 0;
						Object.assign(btn.style, {
							position: "absolute",
							left: `${Math.round(sIdx * slotStep)}px`,
							top: "0px",
							margin: "0px",
							zIndex: "5",
						});
					}
				}
			}
		});

		syncButtonStates(currentUnit);
	};

	layout();
	const mutation = new view.MutationObserver(() => syncButtonStates(currentUnit));
	mutation.observe(dialog.content, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
	const resize = view.ResizeObserver ? new view.ResizeObserver(layout) : null;
	if (ui?.arena) resize?.observe(ui.arena);
	view.addEventListener("resize", layout);

	states.set(dialog, {
		layout,
		cleanup() {
			mutation.disconnect();
			resize?.disconnect();
			view.removeEventListener("resize", layout);
			unmountSkillWindowChrome(dialog);
			dialog.classList.remove("hh-skill2025-zone-dialog");
		},
	});
	return true;
}

export function decorateSourceSwapCardDialog(dialog, event, context = {}) {
	const { ui, get, lib, game, _status } = context;
	if (!isMoveCardButtonEvent(event, dialog)) return false;
	if (states.has(dialog)) {
		states.get(dialog).layout();
		return true;
	}

	const parent = event.getParent?.() || event.parent;
	const sourceSeat = event.targets0 || parent?.result?.targets?.[0];
	const destSeat = event.targets1 || parent?.result?.targets?.[1];
	if (!sourceSeat || !destSeat) return false;

	const buttons = Array.from(dialog.buttons || []);
	if (!buttons.length) return false;

	const doc = dialog.ownerDocument;
	const view = doc?.defaultView;
	if (!doc || !view) return false;

	const needJudge = !event.nojudge;
	dialog.classList.add("hh-skill2025-zone-dialog", "hh-skill2025-swap-dialog");

	const title = resolveSkillWindowTitle(parent || event, dialog, { get, lib });
	const srcName = resolveSkillWindowPlayerName(sourceSeat, { lib, get }) || stripHtml(get?.slimName?.(sourceSeat) || get?.translation?.(sourceSeat) || "来源");
	const dstName = resolveSkillWindowPlayerName(destSeat, { lib, get }) || stripHtml(get?.slimName?.(destSeat) || get?.translation?.(destSeat) || "目标");
	const desc = `点击或拖动卡牌，将其从${srcName}移动至${dstName}`;
	const chrome = mountSkillWindowChrome(dialog, {
		ui,
		_status,
		title,
		desc,
		needHideWindow: true,
	});

	for (const child of Array.from(dialog.content.children)) {
		child.classList.add("hh-zone-original");
		if (child.classList.contains("buttons")) {
			child.classList.add("hh-swap-buttons-host");
		}
	}

	const topTitle = createAreaTitleNode(doc, srcName);
	const botTitle = createAreaTitleNode(doc, dstName);
	chrome.stage.append(topTitle, botTitle);

	const isSlotAbolished = (seat, slotIdx) => {
		if (!seat) return false;
		if (slotIdx < 5) {
			return Boolean(seat.isDisabled?.(`equip${slotIdx + 1}`) || seat.disabledEquip?.includes?.(`equip${slotIdx + 1}`));
		}
		return Boolean(seat.isDisabledJudge?.() || seat.disabledJudge);
	};

	const slotLabels = needJudge ? [...EQUIP_SLOT_NAMES, ...JUDGE_SLOT_NAMES] : [...EQUIP_SLOT_NAMES];
	const topSlots = slotLabels.map((lbl, idx) => {
		const abolished = isSlotAbolished(sourceSeat, idx);
		const s = createCardSlotNode(doc, abolished ? "已废除" : lbl, abolished ? "is-abolished" : "");
		chrome.stage.appendChild(s);
		return s;
	});
	const botSlots = slotLabels.map((lbl, idx) => {
		const abolished = isSlotAbolished(destSeat, idx);
		const s = createCardSlotNode(doc, abolished ? "已废除" : lbl, abolished ? "is-abolished" : "");
		chrome.stage.appendChild(s);
		return s;
	});

	const getBoardSlot = card => {
		const pos = get?.position?.(card);
		const cardType = get?.type?.(card);
		const judgeIdx = getJudgeSlotIndex(card);
		if (pos === "j" || cardType === "delay" || (cardType !== "equip" && judgeIdx >= 0)) {
			return 5 + (judgeIdx >= 0 ? judgeIdx : 0);
		}
		return getEquipmentSlotIndex(card, { get });
	};

	const usedTopSlots = new Set();
	const buttonSlotMap = new Map();
	for (const btn of buttons) {
		let idx = getBoardSlot(btn.link);
		if (idx >= slotLabels.length) idx = slotLabels.length - 1;
		while (usedTopSlots.has(idx) && idx + 1 < slotLabels.length) idx++;
		usedTopSlots.add(idx);
		buttonSlotMap.set(btn, idx);
		btn.classList.add("hh-swap-movable-btn");
	}

	// Render dimmed ghosts for source cards (staying behind when moved) + non-movable field cards.
	const ghostEntries = [];
	const movableLinks = new Set(buttons.map(b => b.link));

	const createRefCard = (card, slotIdx, isBottom) => {
		if (!card || typeof ui?.create?.button !== "function" || slotIdx >= slotLabels.length) return;
		const ref = ui.create.button(card, "card", undefined, true);
		ref.classList.add("hh-skill2025-ref-card", "hh-skill2025-unselectable");
		chrome.stage.appendChild(ref);
		ghostEntries.push({ node: ref, slotIdx, isBottom });
	};

	for (const [btn, sIdx] of buttonSlotMap.entries()) {
		createRefCard(btn.link, sIdx, false);
	}
	for (const card of sourceSeat.getCards?.(needJudge ? "ej" : "e") || []) {
		if (movableLinks.has(card)) continue;
		const sIdx = getBoardSlot(card);
		if (!usedTopSlots.has(sIdx)) {
			usedTopSlots.add(sIdx);
			createRefCard(card, sIdx, false);
		}
	}
	const usedBotSlots = new Set();
	for (const card of destSeat.getCards?.(needJudge ? "ej" : "e") || []) {
		const sIdx = getBoardSlot(card);
		if (!usedBotSlots.has(sIdx)) {
			usedBotSlots.add(sIdx);
			createRefCard(card, sIdx, true);
		}
	}

	let currentUnit = 1;
	let currentTopY = 70;
	let currentBotY = 250;
	const slotXMap = [];

	const syncMovablePositions = (animate = true) => {
		for (const [btn, sIdx] of buttonSlotMap.entries()) {
			if (btn === dragState?.btn) continue;
			scaleCardNode(btn, currentUnit);
			const x = slotXMap[sIdx] ?? 0;
			const selected = btn.classList.contains("selected");
			const y = selected ? currentBotY : currentTopY;
			btn.style.transition = animate ? "left 150ms ease, top 150ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
			btn.style.position = "absolute";
			btn.style.left = `${x}px`;
			btn.style.top = `${y}px`;
			btn.style.margin = "0px";
			btn.style.zIndex = selected ? "25" : "15";
		}
	};

	let dragState = null;
	let suppressClickBtn = null;
	const getPointerXY = ev => {
		const point = ev.touches?.[0] || ev.changedTouches?.[0] || ev;
		return { x: Number(point?.clientX) || 0, y: Number(point?.clientY) || 0 };
	};
	const onDragMove = ev => {
		if (!dragState) return;
		const pt = getPointerXY(ev);
		const dx = pt.x - dragState.startX;
		const dy = pt.y - dragState.startY;
		if (!dragState.moved && Math.hypot(dx, dy) >= 8) {
			dragState.moved = true;
			dragState.btn.style.transition = "none";
			dragState.btn.style.zIndex = "35";
		}
		if (dragState.moved) {
			if (ev.cancelable) ev.preventDefault();
			dragState.btn.style.left = `${Math.round(dragState.origLeft + dx)}px`;
			dragState.btn.style.top = `${Math.round(dragState.origTop + dy)}px`;
		}
	};
	const onDragEnd = ev => {
		if (!dragState) return;
		const active = dragState;
		dragState = null;
		view.removeEventListener("mousemove", onDragMove);
		view.removeEventListener("mouseup", onDragEnd);
		view.removeEventListener("touchmove", onDragMove);
		view.removeEventListener("touchend", onDragEnd);
		view.removeEventListener("touchcancel", onDragEnd);
		if (!active.moved) return;

		const pt = getPointerXY(ev);
		const dy = pt.y - active.startY;
		const currentTop = active.origTop + dy;
		const midY = (currentTopY + currentBotY) / 2;
		const wasSelected = active.btn.classList.contains("selected");
		const shouldToggle = wasSelected ? currentTop < midY : currentTop >= midY;
		if (shouldToggle && typeof active.btn.click === "function") {
			active.btn.click();
		}
		suppressClickBtn = active.btn;
		setTimeout(() => {
			if (suppressClickBtn === active.btn) suppressClickBtn = null;
		}, 60);
		syncMovablePositions(true);
	};

	for (const [btn, sIdx] of buttonSlotMap.entries()) {
		btn.addEventListener(
			"click",
			ev => {
				if (suppressClickBtn === btn) {
					suppressClickBtn = null;
					ev.stopImmediatePropagation?.();
					ev.preventDefault();
				}
			},
			true
		);
		const startDrag = ev => {
			if (!(btn.classList.contains("selectable") || btn.classList.contains("selected"))) return;
			if (ev.button && ev.button !== 0) return;
			const pt = getPointerXY(ev);
			const origLeft = slotXMap[sIdx] ?? (parseFloat(btn.style.left) || 0);
			const origTop = btn.classList.contains("selected") ? currentBotY : currentTopY;
			dragState = {
				btn,
				startX: pt.x,
				startY: pt.y,
				origLeft,
				origTop,
				moved: false,
			};
			view.addEventListener("mousemove", onDragMove);
			view.addEventListener("mouseup", onDragEnd);
			view.addEventListener("touchmove", onDragMove, { passive: false });
			view.addEventListener("touchend", onDragEnd);
			view.addEventListener("touchcancel", onDragEnd);
		};
		btn.addEventListener("mousedown", startDrag);
		btn.addEventListener("touchstart", startDrag, { passive: true });
	}

	const layout = () => {
		const arena = ui?.arena || dialog.parentElement;
		const arenaW = arena?.clientWidth || view.innerWidth || 1280;
		const arenaH = arena?.clientHeight || view.innerHeight || 720;

		const slotCount = slotLabels.length;
		const designCardsW =
			(slotCount - 1) * DESIGN_SWAP_STEP +
			NATIVE_CARD.width +
			(needJudge ? DESIGN_SWAP_JUDGE_DX : 0);
		const designContentWidth = 60 + designCardsW;

		const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
			winStyle: 1,
			designContentWidth,
		});
		currentUnit = metrics.unit;
		applySkillWindowMetricsToElement(dialog, metrics, false);
		syncShowButtonMetrics(dialog, metrics);

		currentTopY = Math.round(70 * currentUnit);
		currentBotY = Math.round(250 * currentUnit);
		const totalRowW = designContentWidth * currentUnit;
		const startX = Math.round((arenaW - totalRowW) / 2);
		const cardsStartX = Math.round(startX + 60 * currentUnit);
		const cardW = Math.round(NATIVE_CARD.width * currentUnit);
		const cardH = Math.round(NATIVE_CARD.height * currentUnit);

		Object.assign(topTitle.style, {
			left: `${startX}px`,
			top: `${Math.round(currentTopY + 3 * currentUnit)}px`,
			width: `${Math.round(44 * currentUnit)}px`,
			height: `${Math.round(160 * currentUnit)}px`,
		});
		Object.assign(botTitle.style, {
			left: `${startX}px`,
			top: `${Math.round(currentBotY + 3 * currentUnit)}px`,
			width: `${Math.round(44 * currentUnit)}px`,
			height: `${Math.round(160 * currentUnit)}px`,
		});

		slotXMap.length = 0;
		for (let i = 0; i < slotCount; i++) {
			const dx = i >= 5 ? DESIGN_SWAP_JUDGE_DX * currentUnit : 0;
			const sx = Math.round(cardsStartX + i * DESIGN_SWAP_STEP * currentUnit + dx);
			slotXMap.push(sx);
			Object.assign(topSlots[i].style, {
				left: `${sx}px`,
				top: `${currentTopY}px`,
				width: `${cardW}px`,
				height: `${cardH}px`,
			});
			Object.assign(botSlots[i].style, {
				left: `${sx}px`,
				top: `${currentBotY}px`,
				width: `${cardW}px`,
				height: `${cardH}px`,
			});
		}

		for (const g of ghostEntries) {
			scaleCardNode(g.node, currentUnit);
			Object.assign(g.node.style, {
				position: "absolute",
				left: `${slotXMap[g.slotIdx] ?? 0}px`,
				top: `${g.isBottom ? currentBotY : currentTopY}px`,
				margin: "0px",
				zIndex: "4",
			});
		}

		for (const host of dialog.content.querySelectorAll(".hh-swap-buttons-host")) {
			Object.assign(host.style, {
				position: "absolute",
				left: "0px",
				top: "0px",
				width: `${arenaW}px`,
				height: `${metrics.panelHeight}px`,
				pointerEvents: "none",
			});
		}

		syncMovablePositions(false);
	};

	layout();
	const mutation = new view.MutationObserver(() => syncMovablePositions(true));
	mutation.observe(dialog.content, { subtree: true, attributes: true, attributeFilter: ["class"] });
	const resize = view.ResizeObserver ? new view.ResizeObserver(layout) : null;
	if (ui?.arena) resize?.observe(ui.arena);
	view.addEventListener("resize", layout);

	states.set(dialog, {
		layout,
		cleanup() {
			dragState = null;
			view.removeEventListener("mousemove", onDragMove);
			view.removeEventListener("mouseup", onDragEnd);
			view.removeEventListener("touchmove", onDragMove);
			view.removeEventListener("touchend", onDragEnd);
			view.removeEventListener("touchcancel", onDragEnd);
			mutation.disconnect();
			resize?.disconnect();
			view.removeEventListener("resize", layout);
			unmountSkillWindowChrome(dialog);
			dialog.classList.remove("hh-skill2025-zone-dialog", "hh-skill2025-swap-dialog");
		},
	});
	return true;
}

export function closeSourceZoneDialog(dialog) {
	states.get(dialog)?.cleanup();
	states.delete(dialog);
}
