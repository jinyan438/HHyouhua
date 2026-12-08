// 2025 SkillWindow Move/Sort Dialog ($Ss / MRs / CRs / mRs / URs / TRs) + AI Spectator Live Preview.
import {
	NATIVE_CARD,
	WIN_STYLES,
	stripHtml,
	computeSkillWindowMetrics,
	resolveSkillWindowTitle,
	resolveSkillWindowDesc,
	createAreaTitleNode,
	createCardSlotNode,
	applySkillWindowMetricsToElement,
	scaleCardNode,
	mountSkillWindowChrome,
	syncShowButtonMetrics,
	unmountSkillWindowChrome,
} from "./sourceSkillWindowCore.js";
import { suspendSourceRevealCards, isSourceRevealCard } from "./sourceReveal.js";

const states = new WeakMap();
const moveEvents = new Set(["chooseToMove", "chooseToMove_new"]);
const DESIGN_CARD_GAP = 13;
const DESIGN_LABEL_OFFSET = 60;
const DESIGN_GROUP_GAP = 36;
const AI_FULL_BAR_MS = 15000;
const PUBLIC_MOVE_SKILLS = new Set([
	"shelie", "reshelie", "chengxiang", "rechengxiang", "olchengxiang",
	"yanjiao", "olyajiao", "wugu", "caiyi",
]);

function chooseMoveWinStyle(rowCount) {
	if (rowCount <= 1) return { winStyle: 2, showEx: false };
	if (rowCount === 2) return { winStyle: 1, showEx: false };
	return { winStyle: 1, showEx: true };
}

export function getSourceMoveLayout(width, height, rows, columns, groups = 1, expanded = false, rowHeaderHeight = 0) {
	const rowCount = Math.max(1, Number(rows) || 1);
	const colCount = Math.max(1, Number(columns) || 1);
	const groupCount = Math.max(1, Number(groups) || 1);
	const { winStyle, showEx } = chooseMoveWinStyle(rowCount);
	const spec = WIN_STYLES[winStyle];

	const perGroupCols = Math.max(1, Math.ceil(colCount / groupCount));
	const singleGroupDesignW = DESIGN_LABEL_OFFSET + perGroupCols * NATIVE_CARD.width + Math.max(0, perGroupCols - 1) * DESIGN_CARD_GAP;
	const designContentWidth = groupCount * singleGroupDesignW + Math.max(0, groupCount - 1) * DESIGN_GROUP_GAP;
	const designRowGap = rowCount <= 2 ? 6 : 10;
	const designBodyH = rowCount * NATIVE_CARD.height + Math.max(0, rowCount - 1) * designRowGap;
	const designContentHeight = rowCount > 2 ? designBodyH + 16 + rowHeaderHeight : 0;

	const metrics = computeSkillWindowMetrics(width, height, {
		winStyle,
		designContentWidth,
		designContentHeight,
		maxUnit: expanded ? 1.25 : 1.08,
	});
	const { unit } = metrics;
	const cardWidth = NATIVE_CARD.width * unit;
	const cardHeight = NATIVE_CARD.height * unit;
	const gap = DESIGN_CARD_GAP * unit;
	const step = cardWidth + gap;
	const label = Math.round(44 * unit);
	const labelOffset = DESIGN_LABEL_OFFSET * unit;
	const groupGap = DESIGN_GROUP_GAP * unit;

	const rowPositions = [];
	if (rowCount === 1) {
		rowPositions.push(Math.round(spec.topCardY * unit));
	} else if (rowCount === 2) {
		rowPositions.push(Math.round(spec.topCardY * unit), Math.round(spec.bottomCardY * unit));
	} else {
		const startY = Math.round(68 * unit);
		const rowStep = Math.round((NATIVE_CARD.height + designRowGap) * unit);
		for (let r = 0; r < rowCount; r++) rowPositions.push(startY + r * rowStep);
	}
	for (let r = 0; r < rowPositions.length; r++) rowPositions[r] += Math.round(rowHeaderHeight * unit);

	const contentTop = rowPositions[0];
	const lastRowBottom = rowPositions[rowPositions.length - 1] + cardHeight;
	const bodyHeight = Math.round(lastRowBottom - contentTop);
	const board = Math.min(
		Math.max(180, width - 16),
		Math.round(designContentWidth * unit)
	);
	const visiblePanelHeight = Math.round(metrics.bgTop + metrics.bgHeight);
	const top = Math.max(0, Math.min(metrics.panelTop, Math.max(0, height - visiblePanelHeight - 2)));

	return {
		unit,
		winStyle,
		showEx,
		metrics,
		board,
		label,
		labelOffset,
		groupGap,
		scale: unit,
		cardWidth,
		cardHeight,
		gap,
		step,
		bodyHeight,
		contentTop,
		panelHeight: Math.max(visiblePanelHeight, contentTop + bodyHeight + 20),
		top,
		rowPositions,
	};
}

export function getSourceMoveTitle(event, get, lib) {
	return resolveSkillWindowTitle(event, null, { get, lib });
}

function findRows(dialog) {
	const children = Array.from(dialog?.content?.children || []);
	const isGuanxing = node =>
		node?.matches ? node.matches(".buttons.guanxing") : Boolean(node?.classList?.contains("buttons") && node?.classList?.contains("guanxing"));
	const legacy = children.filter(isGuanxing);
	if (legacy.length) {
		return legacy.map(cards => {
			const idx = children.indexOf(cards);
			let label = cards.previousElementSibling ?? (idx > 0 ? children[idx - 1] : null);
			const selectAll = label?.classList?.contains("select-all") ? label : null;
			if (selectAll) {
				const sIdx = children.indexOf(selectAll);
				label = selectAll.previousElementSibling ?? (sIdx > 0 ? children[sIdx - 1] : null);
			}
			return { container: null, groups: [{ cards, label, selectAll }] };
		});
	}
	return children
		.filter(node => node.classList?.contains("row-container"))
		.map(container => {
			const cells = Array.from(container.children);
			if (cells.length < 2 || cells.length % 2) return null;
			const groups = [];
			for (let i = 0; i < cells.length; i += 2) {
				groups.push({ label: cells[i], cards: cells[i + 1], selectAll: null });
			}
			return { container, groups };
		})
		.filter(Boolean);
}

function resolveGroupSlotCounts(rows, event) {
	const allGroups = rows.flatMap(r => r.groups);
	const fixedSize = isSwapOnlyMove(event, allGroups.map(group => Array.from(group.cards?.children || [])));
	const totalCards = Math.max(1, allGroups.reduce((sum, g) => sum + (g.cards?.children?.length || 0), 0));
	const skillName = String(event?.skill || event?.getParent?.()?.skill || event?.getParent?.()?.name || "");
	const isXunxun = /xunxun/i.test(skillName);

	return rows.map(row =>
		row.groups.map(group => {
			const currentCount = group.cards?.children?.length || 0;
			if (fixedSize) return Math.max(1, currentCount);
			const labelText = stripHtml(group.label?.textContent || "");
			if (row.groups.length > 1) {
				return Math.max(1, currentCount, Math.ceil(totalCards / row.groups.length));
			}
			if (isXunxun && labelText.includes("顶")) {
				return Math.max(currentCount, Math.min(2, totalCards));
			}
			return Math.max(1, currentCount, totalCards);
		})
	);
}

function isSwapOnlyMove(event, groups) {
	if (typeof event?.filterMove !== "function" || groups.length < 2) return false;
	const moved = groups.map(buttons => buttons.map(button => button.link));
	let checked = false;
	try {
		for (const [index, buttons] of groups.entries()) {
			for (const button of buttons) {
				for (let target = 0; target < groups.length; target++) {
					if (target === index) continue;
					checked = true;
					if (event.filterMove(button, target, moved)) return false;
				}
			}
		}
	} catch {
		// Specialized filters may require an active native drag; retain free slots.
		return false;
	}
	return checked;
}

export function getSourceMoveAreaLabel(value) {
	const clean = stripHtml(value);
	const match = clean.match(/^([^（(]+)[（(](.*)[）)]$/);
	const label = (match ? match[1].trim() : clean).replace(/^[〖【][^〗】]+[〗】](?=展示)/, "").replace(/^你的手牌$/, "手牌");
	return { label, detail: match ? match[2].replace(/\s*([<>=])\s*/g, " $1 ").trim() : "" };
}

export function decorateSourceMoveDialog(dialog, event, context = {}) {
	const { ui, get, lib, game, _status } = context;
	if (!moveEvents.has(event?.name) || event.dialog !== dialog) return false;
	if (states.has(dialog)) {
		states.get(dialog).layout();
		return true;
	}
	const rows = findRows(dialog);
	if (!rows.length) return false;

	const doc = dialog.ownerDocument;
	const view = doc?.defaultView;
	if (!doc || !view) return false;

	const allGroups = rows.flatMap(row => row.groups);
	const slotMatrix = resolveGroupSlotCounts(rows, event);
	const maxRowSlots = Math.max(1, ...slotMatrix.map(counts => counts.reduce((a, b) => a + b, 0)));
	const maxGroupsPerRow = Math.max(1, ...rows.map(r => r.groups.length));
	const rowHeaderHeight = allGroups.some(group => typeof group.cards.textPrompt === "function" || getSourceMoveAreaLabel(group.label?.textContent).detail) ? 24 : 0;

	dialog.classList.add("hh-source-move-dialog");
	const revealVisibility = suspendSourceRevealCards(ui?.arena, allGroups.flatMap(group => Array.from(group.cards.children, button => button.link)));
	const title = getSourceMoveTitle(event, get, lib);
	const desc = resolveSkillWindowDesc(event, dialog, { get, lib, game, isSelf: true });
	const chrome = mountSkillWindowChrome(dialog, {
		ui,
		_status,
		title,
		desc,
		needHideWindow: true,
		onToggleCollapse: collapsed => revealVisibility?.setActive(!collapsed),
	});

	for (const child of Array.from(dialog.content.children)) {
		child.classList.add("hh-move-original");
	}

	const groupMeta = [];
	rows.forEach((row, rowIndex) => {
		if (row.container) {
			row.container.classList.add("hh-move-grid-row");
		}
		row.groups.forEach((group, groupIndex) => {
			group.cards.classList.add("hh-move-cards");
			group.label?.classList.add("hh-move-label");
			group.selectAll?.classList.add("hh-move-select-all");

			const areaLabel = getSourceMoveAreaLabel(group.label?.textContent || "");
			const areaTitle = createAreaTitleNode(doc, areaLabel.label);
			chrome.stage.appendChild(areaTitle);
			const detailEl = doc.createElement("div");
			detailEl.className = "hh-move-row-detail";
			detailEl.textContent = areaLabel.detail;
			detailEl.hidden = !areaLabel.detail;
			chrome.stage.appendChild(detailEl);

			const slotCount = slotMatrix[rowIndex][groupIndex];
			const slots = [];
			for (let s = 0; s < slotCount; s++) {
				const slotNode = createCardSlotNode(doc, "");
				chrome.stage.appendChild(slotNode);
				slots.push(slotNode);
			}
			groupMeta.push({
				rowIndex,
				groupIndex,
				groupsInRow: row.groups.length,
				rowContainer: row.container,
				group,
				areaTitle,
				detailEl,
				slots,
				slotCount,
			});
		});
	});

	let currentUnit = 1;
	const syncCardScales = () => {
		for (const meta of groupMeta) {
			const { label: text, detail } = getSourceMoveAreaLabel(meta.group.label?.textContent || "");
			const textSpan = meta.areaTitle.querySelector(".hh-skill2025-area-title-text");
			if (textSpan && text && textSpan.textContent !== text) {
				textSpan.textContent = text;
				meta.areaTitle.classList.toggle("is-long", text.length > 4);
			}
			if (meta.detailEl.textContent !== detail) meta.detailEl.textContent = detail;
			meta.detailEl.hidden = !detail;
			for (const card of Array.from(meta.group.cards.children)) {
				const scale = scaleCardNode(card, currentUnit);
				const usesNativeCardSize =
					card.classList?.contains("hh-original-card") ||
					card.classList?.contains("hh-skill2025-facedown-btn") ||
					card.classList?.contains("card");
				const baseW = usesNativeCardSize && card.dataset?.hhLegacyCard !== "true" ? NATIVE_CARD.width : NATIVE_CARD.legacyWidth;
				card.style.marginRight = `${Math.round((NATIVE_CARD.width * currentUnit - baseW) * 100) / 100}px`;
				if (card.copy?.style && scale) {
					card.copy.style.scale = String(scale);
				}
			}
		}
	};

	const layout = () => {
		const arena = ui?.arena || dialog.parentElement;
		const arenaW = arena?.clientWidth || view.innerWidth || 1280;
		const arenaH = arena?.clientHeight || view.innerHeight || 720;
		const sizing = getSourceMoveLayout(arenaW, arenaH, rows.length, maxRowSlots, maxGroupsPerRow, false, rowHeaderHeight);
		currentUnit = sizing.unit;

		applySkillWindowMetricsToElement(dialog, sizing.metrics, sizing.showEx);
		syncShowButtonMetrics(dialog, sizing.metrics);

		for (const [prop, val] of Object.entries({
			"board-width": sizing.board,
			"label-width": sizing.label,
			"card-width": sizing.cardWidth,
			"card-height": sizing.cardHeight,
			"gap": sizing.gap,
			"step": sizing.step,
			"body-height": sizing.bodyHeight,
			"content-top": sizing.contentTop,
			"panel-height": sizing.panelHeight,
			"top": sizing.top,
		})) {
			dialog.style.setProperty(`--hh-move-${prop}`, `${val}px`);
		}
		dialog.style.setProperty("--hh-move-scale", String(sizing.unit));

		for (let r = 0; r < rows.length; r++) {
			const rowGroups = groupMeta.filter(m => m.rowIndex === r);
			const rowY = sizing.rowPositions[r];
			const totalRowW = rowGroups.reduce((acc, m, idx) => {
				const cardsW = m.slotCount * sizing.cardWidth + Math.max(0, m.slotCount - 1) * sizing.gap;
				return acc + sizing.labelOffset + cardsW + (idx > 0 ? sizing.groupGap : 0);
			}, 0);
			let cursorX = Math.round((arenaW - totalRowW) / 2);

			if (rows[r].container) {
				Object.assign(rows[r].container.style, {
					position: "absolute",
					left: "0px",
					top: "0px",
					width: `${arenaW}px`,
					height: `${sizing.panelHeight}px`,
					pointerEvents: "none",
				});
			}

			for (const meta of rowGroups) {
				const cardsX = Math.round(cursorX + sizing.labelOffset);
				const cardsW = Math.round(meta.slotCount * sizing.cardWidth + Math.max(0, meta.slotCount - 1) * sizing.gap);

				Object.assign(meta.areaTitle.style, {
					left: `${Math.round(cursorX)}px`,
					top: `${Math.round(rowY + 3 * sizing.unit)}px`,
					width: `${Math.round(44 * sizing.unit)}px`,
					height: `${Math.round(160 * sizing.unit)}px`,
				});
				Object.assign(meta.detailEl.style, {
					left: `${cardsX}px`,
					top: `${Math.round(rowY - 22 * sizing.unit)}px`,
					width: `${cardsW}px`,
				});

				meta.slots.forEach((slotNode, sIdx) => {
					Object.assign(slotNode.style, {
						left: `${Math.round(cardsX + sIdx * sizing.step)}px`,
						top: `${rowY}px`,
						width: `${Math.round(sizing.cardWidth)}px`,
						height: `${Math.round(sizing.cardHeight)}px`,
					});
				});

				Object.assign(meta.group.cards.style, {
					position: "absolute",
					left: `${cardsX}px`,
					top: `${rowY}px`,
					width: `${Math.max(cardsW, Math.round(sizing.cardWidth))}px`,
					height: `${Math.round(sizing.cardHeight)}px`,
					gap: `${sizing.gap}px`,
					pointerEvents: "auto",
				});

				if (meta.group.selectAll) {
					Object.assign(meta.group.selectAll.style, {
						left: `${Math.round(cursorX)}px`,
						top: `${Math.round(rowY + 162 * sizing.unit)}px`,
					});
				}

				cursorX += sizing.labelOffset + cardsW + sizing.groupGap;
			}
		}

		syncCardScales();
	};

	layout();
	const mutation = new view.MutationObserver(syncCardScales);
	mutation.observe(dialog.content, { childList: true, subtree: true, characterData: true });
	const resize = view.ResizeObserver ? new view.ResizeObserver(layout) : null;
	if (ui?.arena) resize?.observe(ui.arena);
	view.addEventListener("resize", layout);

	states.set(dialog, {
		layout,
		cleanup() {
			mutation.disconnect();
			resize?.disconnect();
			view.removeEventListener("resize", layout);
			revealVisibility?.dispose();
			unmountSkillWindowChrome(dialog);
			dialog.classList.remove("hh-source-move-dialog");
		},
	});
	return true;
}

export function closeSourceMoveDialog(dialog) {
	states.get(dialog)?.cleanup();
	states.delete(dialog);
}

export function updateSourceLoadingDialog(dialog, { ui, event }) {
	if (!dialog?.classList || dialog.classList.contains("hh-skill2025-window")) return;
	const enabled =
		ui?.arena?.dataset?.loadingStyle === "onlineUI" &&
		!moveEvents.has(event?.name) &&
		!dialog.classList.contains("hh-source-move-dialog") &&
		dialog.matches?.(".scroll1:not(.dclieqiong), .scroll2:not(.dclieqiong), .addNewRow:not(.dclieqiong)");
	dialog.classList.toggle("hh-source-loading-dialog", Boolean(enabled));
	const caption = Array.from(dialog.content?.children || []).find(node => node.classList?.contains("caption"));
	caption?.classList.toggle("hh-loading-heading", Boolean(enabled));
	if (!enabled) return;
	dialog.dataset.hhLoadingTitle = caption?.textContent || "";
	const arenaHeight = ui.arena.clientHeight || dialog.ownerDocument.defaultView.innerHeight;
	const height = Math.min(arenaHeight - 42, Math.max(210, dialog.content.scrollHeight + 78));
	dialog.style.setProperty("--hh-loading-height", `${height}px`);
	dialog.style.setProperty("--hh-loading-top", `${Math.max(4, Math.min(arenaHeight * 0.1, arenaHeight - height - 45))}px`);
}

function extractMoveGroupsForPreview(event) {
	const rawList = Array.isArray(event?.list) ? event.list : [];
	const moved = Array.isArray(event?.result?.moved) ? event.result.moved : [];
	if (!rawList.length || !moved.length) return null;

	const extractCards = spec => {
		if (!spec) return [];
		if (Array.isArray(spec)) {
			if (spec.length === 2 && Array.isArray(spec[0]) && typeof spec[1] === "string") {
				return spec[0].slice();
			}
			return spec.slice();
		}
		return [];
	};

	const rows = [];
	let flatIndex = 0;
	for (const entry of rawList) {
		if (!Array.isArray(entry)) continue;
		const normalized = Array.isArray(entry[0]) ? entry : [entry];
		const rowGroups = [];
		for (const sub of normalized) {
			const label = stripHtml(sub?.[0] || "");
			const initialCards = extractCards(sub?.[1]);
			const finalCards = Array.isArray(moved[flatIndex]) ? moved[flatIndex].slice() : initialCards.slice();
			rowGroups.push({
				groupIndex: flatIndex,
				label,
				initialCards,
				finalCards,
			});
			flatIndex++;
		}
		if (rowGroups.length) rows.push(rowGroups);
	}
	return rows.length ? rows : null;
}

function isMoveCardVisibleToViewer(card, event, { get, game, lib, ui } = {}) {
	if (!card) return false;
	if (event?.visible) return true;
	const player = event?.player;
	if (player && player === game?.me) return true;
	if (player?.isUnderControl?.(true, game?.me)) return true;
	if (get?.is?.shownCard?.(card)) return true;
	if (isSourceRevealCard(ui?.arena, card)) return true;
	const seen = new Set();
	for (let cur = event; cur && !seen.has(cur); cur = cur.getParent?.() || cur.parent) {
		seen.add(cur);
		const skillId = String(cur.skill || cur.name || "").replace(/_(?:backup|cost|sort)$/, "");
		if (PUBLIC_MOVE_SKILLS.has(skillId)) return true;
	}
	return false;
}

export function createAiMovePreviewController(context, environment = {}) {
	const { lib, game, ui, get, _status } = context;
	const env = {
		now: () => performance.now(),
		setTimer: (fn, ms) => setTimeout(fn, ms),
		clearTimer: id => clearTimeout(id),
		setInterval: (fn, ms) => setInterval(fn, ms),
		clearInterval: id => clearInterval(id),
		...environment,
	};

	let currentSession = null;

	function stop(token = null) {
		if (!currentSession) return;
		if (token && currentSession.token !== token) return;
		const session = currentSession;
		currentSession = null;
		for (const t of session.timers) env.clearTimer(t);
		if (session.tickId !== null) env.clearInterval(session.tickId);
		session.resize?.disconnect();
		session.view?.removeEventListener("resize", session.layout);
		session.revealVisibility?.dispose();
		unmountSkillWindowChrome(session.dialog);
		session.dialog.remove();
	}

	function start(player, duration, event, token = Symbol("ai-move")) {
		if (!moveEvents.has(event?.name)) return null;
		if (_status?.connectMode || game?.online || _status?.video || _status?.over || game?.chess) return null;
		if (!ui?.arena || !event?.result?.bool) return null;
		const rows = extractMoveGroupsForPreview(event);
		if (!rows) return null;

		stop();
		const doc = ui.arena.ownerDocument;
		const view = doc?.defaultView;
		if (!doc || !view) return null;

		const dialog = doc.createElement("div");
		dialog.className = "dialog hh-source-move-dialog hh-skill2025-ai-move";
		const title = getSourceMoveTitle(event, get, lib);
		const desc = resolveSkillWindowDesc(event, dialog, { get, lib, game, isSelf: false });
		let revealVisibility;
		const chrome = mountSkillWindowChrome(dialog, {
			ui,
			_status,
			title,
			desc,
			needHideWindow: true,
			onToggleCollapse: collapsed => revealVisibility?.setActive(!collapsed),
		});

		const flatGroups = rows.flat();
		const allCards = [];
		for (const g of flatGroups) {
			for (const c of g.initialCards) if (c && !allCards.includes(c)) allCards.push(c);
			for (const c of g.finalCards) if (c && !allCards.includes(c)) allCards.push(c);
		}
		const totalCards = Math.max(1, allCards.length);
		revealVisibility = suspendSourceRevealCards(ui.arena, allCards);
		const fixedSize = isSwapOnlyMove(event, flatGroups.map(group => group.initialCards.map(card => ({ link: card }))));
		const skillName = String(event?.skill || event?.getParent?.()?.skill || "");
		const isXunxun = /xunxun/i.test(skillName);

		const groupViews = rows.map((rowGroups, rIdx) =>
			rowGroups.map((g, gIdx) => {
				const slotCount =
					fixedSize ? Math.max(1, g.initialCards.length, g.finalCards.length) : rowGroups.length > 1
						? Math.max(1, g.initialCards.length, g.finalCards.length, Math.ceil(totalCards / rowGroups.length))
						: isXunxun && g.label.includes("顶")
							? Math.max(g.initialCards.length, g.finalCards.length, Math.min(2, totalCards))
							: Math.max(1, g.initialCards.length, g.finalCards.length, totalCards);
				const areaTitle = createAreaTitleNode(doc, g.label);
				chrome.stage.appendChild(areaTitle);
				const slots = Array.from({ length: slotCount }, () => {
					const s = createCardSlotNode(doc, "");
					chrome.stage.appendChild(s);
					return s;
				});
				return {
					...g,
					rowIndex: rIdx,
					groupIndexInRow: gIdx,
					slotCount,
					areaTitle,
					slots,
				};
			})
		);

		const flatGroupViews = groupViews.flat();
		const cardEntries = allCards.map((card, index) => {
			const visible = isMoveCardVisibleToViewer(card, event, { get, game, lib, ui });
			let node;
			if (visible && typeof ui?.create?.button === "function") {
				node = ui.create.button(card, "card", undefined, true);
				node.classList.add("hh-skill2025-ai-card");
			} else {
				node = doc.createElement("div");
				node.className = "hh-skill2025-ai-card is-facedown";
			}
			chrome.stage.appendChild(node);

			let initG = 0;
			let initSlot = index;
			for (const gv of flatGroupViews) {
				const idx = gv.initialCards.indexOf(card);
				if (idx >= 0) {
					initG = gv.groupIndex;
					initSlot = idx;
					break;
				}
			}

			let finalG = initG;
			let finalSlot = initSlot;
			for (const gv of flatGroupViews) {
				const idx = gv.finalCards.indexOf(card);
				if (idx >= 0) {
					finalG = gv.groupIndex;
					finalSlot = idx;
					break;
				}
			}

			return {
				card,
				node,
				visible,
				curGroup: initG,
				curSlot: initSlot,
				finalGroup: finalG,
				finalSlot,
			};
		});

		const maxRowSlots = Math.max(1, ...groupViews.map(rg => rg.reduce((a, b) => a + b.slotCount, 0)));
		const maxGroupsPerRow = Math.max(1, ...groupViews.map(rg => rg.length));

		const slotCoords = new Map();
		let unit = 1;

		const placeCards = (animate = false) => {
			for (const entry of cardEntries) {
				const gv = flatGroupViews[entry.curGroup] || flatGroupViews[0];
				const clampedSlot = Math.max(0, Math.min(gv.slotCount - 1, entry.curSlot));
				const key = `${gv.groupIndex}:${clampedSlot}`;
				const pt = slotCoords.get(key);
				if (!pt) continue;
				entry.node.style.transition = animate
					? "left 150ms cubic-bezier(0.22, 1, 0.36, 1), top 150ms cubic-bezier(0.22, 1, 0.36, 1), transform 150ms cubic-bezier(0.22, 1, 0.36, 1)"
					: "none";
				if (entry.visible && entry.node.classList.contains("button")) {
					scaleCardNode(entry.node, unit);
					entry.node.style.left = `${pt.x}px`;
					entry.node.style.top = `${pt.y}px`;
				} else {
					Object.assign(entry.node.style, {
						left: "0px",
						top: "0px",
						width: `${Math.round(NATIVE_CARD.width * unit)}px`,
						height: `${Math.round(NATIVE_CARD.height * unit)}px`,
						transform: `translate(${pt.x}px, ${pt.y}px)`,
					});
				}
			}
		};

		const layout = () => {
			const arenaW = ui.arena.clientWidth || view.innerWidth || 1280;
			const arenaH = ui.arena.clientHeight || view.innerHeight || 720;
			const { winStyle, showEx } = chooseMoveWinStyle(groupViews.length);
			const perGroupCols = Math.max(1, Math.ceil(maxRowSlots / maxGroupsPerRow));
			const singleW = DESIGN_LABEL_OFFSET + perGroupCols * NATIVE_CARD.width + Math.max(0, perGroupCols - 1) * DESIGN_CARD_GAP;
			const designContentWidth = maxGroupsPerRow * singleW + Math.max(0, maxGroupsPerRow - 1) * DESIGN_GROUP_GAP;
			const designRowGap = groupViews.length <= 2 ? 6 : 10;
			const designBodyH = groupViews.length * NATIVE_CARD.height + Math.max(0, groupViews.length - 1) * designRowGap;
			const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
				winStyle,
				designContentWidth,
				designContentHeight: groupViews.length > 2 ? designBodyH + 16 : 0,
				isSpectator: true,
			});
			unit = metrics.unit;
			applySkillWindowMetricsToElement(dialog, metrics, showEx);
			syncShowButtonMetrics(dialog, metrics);
			dialog.style.setProperty("--hh-move-top", `${metrics.panelTop}px`);
			dialog.style.setProperty("--hh-move-panel-height", `${metrics.panelHeight}px`);

			const spec = WIN_STYLES[winStyle];
			const rowYs =
				groupViews.length === 1
					? [Math.round(spec.topCardY * unit)]
					: groupViews.length === 2
						? [Math.round(spec.topCardY * unit), Math.round(spec.bottomCardY * unit)]
						: Array.from({ length: groupViews.length }, (_, r) => Math.round((68 + r * (NATIVE_CARD.height + designRowGap)) * unit));

			const cardW = NATIVE_CARD.width * unit;
			const cardH = NATIVE_CARD.height * unit;
			const step = (NATIVE_CARD.width + DESIGN_CARD_GAP) * unit;
			const labelOffset = DESIGN_LABEL_OFFSET * unit;
			const groupGap = DESIGN_GROUP_GAP * unit;

			slotCoords.clear();
			groupViews.forEach((rowGroups, rIdx) => {
				const rowY = rowYs[rIdx];
				const totalRowW = rowGroups.reduce((acc, gv, idx) => {
					const w = gv.slotCount * cardW + Math.max(0, gv.slotCount - 1) * DESIGN_CARD_GAP * unit;
					return acc + labelOffset + w + (idx > 0 ? groupGap : 0);
				}, 0);
				let cursorX = Math.round((arenaW - totalRowW) / 2);
				for (const gv of rowGroups) {
					const cardsX = Math.round(cursorX + labelOffset);
					Object.assign(gv.areaTitle.style, {
						left: `${Math.round(cursorX)}px`,
						top: `${Math.round(rowY + 3 * unit)}px`,
						width: `${Math.round(44 * unit)}px`,
						height: `${Math.round(160 * unit)}px`,
					});
					gv.slots.forEach((slotNode, sIdx) => {
						const sx = Math.round(cardsX + sIdx * step);
						Object.assign(slotNode.style, {
							left: `${sx}px`,
							top: `${rowY}px`,
							width: `${Math.round(cardW)}px`,
							height: `${Math.round(cardH)}px`,
						});
						slotCoords.set(`${gv.groupIndex}:${sIdx}`, { x: sx, y: rowY });
					});
					const cardsW = gv.slotCount * cardW + Math.max(0, gv.slotCount - 1) * DESIGN_CARD_GAP * unit;
					cursorX += labelOffset + cardsW + groupGap;
				}
			});

			placeCards(false);
		};

		ui.arena.appendChild(dialog);
		layout();

		const startedAt = env.now();
		const totalMs = Math.max(350, Number(duration) || 1200);
		chrome.setTimerFraction(1);
		const tickId = env.setInterval(() => {
			const elapsed = Math.max(0, env.now() - startedAt);
			chrome.setTimerFraction(Math.max(0, 1 - elapsed / AI_FULL_BAR_MS));
		}, 32);

		const timers = [];
		const changed = cardEntries.filter(e => e.curGroup !== e.finalGroup || e.curSlot !== e.finalSlot);
		if (changed.length) {
			const crossGroup = changed.filter(e => e.curGroup !== e.finalGroup);
			const steps = crossGroup.length ? crossGroup : changed;
			const startRatio = 0.18;
			const endRatio = 0.74;
			steps.forEach((entry, idx) => {
				const at = Math.round(totalMs * (startRatio + ((endRatio - startRatio) * (idx + 0.3)) / Math.max(1, steps.length)));
				timers.push(
					env.setTimer(() => {
						entry.curGroup = entry.finalGroup;
						entry.curSlot = entry.finalSlot;
						placeCards(true);
					}, at)
				);
			});
			timers.push(
				env.setTimer(() => {
					for (const entry of cardEntries) {
						entry.curGroup = entry.finalGroup;
						entry.curSlot = entry.finalSlot;
					}
					placeCards(true);
				}, Math.round(totalMs * 0.8))
			);
		}

		const resize = view.ResizeObserver ? new view.ResizeObserver(layout) : null;
		resize?.observe(ui.arena);
		view.addEventListener("resize", layout);

		currentSession = {
			token,
			dialog,
			timers,
			tickId,
			resize,
			view,
			layout,
			revealVisibility,
		};
		return token;
	}

	lib?.onover?.push?.(() => stop());

	return {
		start,
		stop,
		get active() {
			return Boolean(currentSession);
		},
	};
}

export function setupSourceAiMovePreview(context, environment = {}) {
	const { lib, game, _status } = context;
	if (game.hhAiMovePreview) return game.hhAiMovePreview;
	const controller = createAiMovePreviewController(context, environment);
	game.hhAiMovePreview = controller;

	const progress = game.hhAIThinkProgress;
	if (progress && !progress._hhAiMovePreviewWrapped) {
		const baseBegin = progress.begin.bind(progress);
		const baseEnd = progress.end.bind(progress);
		progress.begin = (player, duration, showTip, event = _status?.event, options = {}) => {
			const token = baseBegin(player, duration, showTip, event, options);
			if (token && moveEvents.has(event?.name)) {
				controller.start(player, duration, event, token);
			}
			return token;
		};
		progress.end = token => {
			controller.stop(token);
			return baseEnd(token);
		};
		progress._hhAiMovePreviewWrapped = true;
	}

	if (lib?.element?.content) {
		for (const name of moveEvents) {
			const orig = lib.element.content[name];
			if (typeof orig !== "function" || orig.compiled || orig._hhAiMoveFallbackWrapped) continue;
			const wrapped = async function (event, trigger, player) {
				const res = await orig.apply(this, arguments);
				if (
					!lib.config?.extension_HH优化_enable_ai_think_delay &&
					!event?.isMine?.() &&
					!event?.isOnline?.() &&
					!_status?.connectMode &&
					!game?.online &&
					!_status?.video &&
					!_status?.over &&
					event?.result?.bool
				) {
					const fallbackMs = Math.round(900 * (Number(lib.config?.extension_HH优化_speed_multiplier) || 1));
					if (fallbackMs >= 200) {
						const token = controller.start(player || event.player, fallbackMs, event);
						if (token) {
							try {
								await new Promise(r => setTimeout(r, fallbackMs));
							} finally {
								controller.stop(token);
							}
						}
					}
				}
				return res;
			};
			wrapped._hhAiMoveFallbackWrapped = true;
			lib.element.content[name] = wrapped;
		}
	}

	return controller;
}
