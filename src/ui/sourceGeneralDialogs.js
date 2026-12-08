// 2025 WuGuFengDengWindow (mSs), ChooseCardWindow / WatchCardWindow (tEs / ySs),
// SelectTurnCardWindow (USs), and MultipleChoiceWindow (VSs / BSs).
import {
	NATIVE_CARD,
	WIN_STYLES,
	stripHtml,
	computeSkillWindowMetrics,
	resolveSkillWindowTitle,
	resolveSkillWindowDesc,
	resolveSkillWindowPlayerName,
	createAreaTitleNode,
	createGeneralBadgeNode,
	resolveVCardBarKey,
	resolveSkillAssetUrl,
	applySkillWindowMetricsToElement,
	scaleCardNode,
	mountSkillWindowChrome,
	syncShowButtonMetrics,
	unmountSkillWindowChrome,
} from "./sourceSkillWindowCore.js";
import { suspendSourceRevealCards } from "./sourceReveal.js";

const states = new WeakMap();

const WUGU_COLS = 4;
const WUGU_GAP_X = 36;
const WUGU_GAP_Y = 7;

export function shouldExcludeFromGeneralSkillWindow(dialog, event, { ui, game } = {}) {
	if (!dialog?.classList || !dialog.content) return true;
	if (game?.chess) return true;
	if (ui?.arena?.classList?.contains("choose-character")) return true;
	const evName = String(event?.name || "");
	if (evName.startsWith("chooseCharacter")) return true;
	if (dialog.classList.contains("hh-source-reveal-dialog") || dialog.classList.contains("hh-source-move-dialog") || dialog.classList.contains("hh-skill2025-zone-dialog") || dialog.classList.contains("hh-skill2025-pindian") || dialog.classList.contains("bosscharacter") || dialog.classList.contains("dclieqiong") || dialog.classList.contains("stone") || dialog.classList.contains("character")) {
		return true;
	}
	// Suppress temporary centered pindian text toast when 2025 PinDianWindow is active
	if (dialog.classList.contains("center") && !dialog.buttons?.length && game?.hhPindianWindow?.active) {
		dialog.style.display = "none";
		return true;
	}
	if (dialog.classList.contains("center") && !dialog.buttons?.length) return true;
	if (dialog.buttons?.some?.(b => b.classList?.contains("character"))) return true;
	if (dialog.querySelector?.(".button.character, .character-buttons")) return true;
	return false;
}

export function isWuguDialog(dialog, event) {
	if (!dialog?.content) return false;
	const firstText = stripHtml(dialog.content.firstChild?.textContent || "");
	if (firstText === "五谷丰登") return true;
	if (dialog.videoId !== undefined) {
		const seen = new Set();
		for (let cur = event; cur && !seen.has(cur); cur = cur.getParent?.() || cur.parent) {
			seen.add(cur);
			if (cur.name === "wugu" || cur.card?.name === "wugu") return true;
		}
	}
	return false;
}

function findPlayerByCardsetionText(rawText, { game, get } = {}) {
	const clean = stripHtml(rawText);
	if (!clean || !Array.isArray(game?.players)) return null;
	const pool = [...(game.players || []), ...(game.dead || [])];
	const dialogMatch = pool.find(player => stripHtml(player.getName?.(true) || "") === clean);
	if (dialogMatch) return dialogMatch;
	const matches = [];
	for (const p of pool) {
		const names = [stripHtml(p.getName?.(true) || ""), resolveSkillWindowPlayerName(p, { get }), stripHtml(get?.translation?.(p) || "")].filter(Boolean);
		if (names.some(n => n === clean || clean.includes(n))) matches.push(p);
	}
	return matches.length === 1 ? matches[0] : null;
}

export function decorateSourceWuguDialog(dialog, event, context = {}) {
	const { ui, get, lib, game, _status } = context;
	if (!isWuguDialog(dialog, event)) return false;
	if (states.has(dialog)) {
		states.get(dialog).layout();
		return true;
	}

	const buttonsWrap = Array.from(dialog.content.children).find(n => n.classList?.contains("buttons"));
	const allCardButtons = buttonsWrap ? Array.from(buttonsWrap.children).filter(n => n.classList?.contains("button")) : [];
	if (!allCardButtons.length) return false;

	const doc = dialog.ownerDocument;
	const view = doc?.defaultView;
	if (!doc || !view) return false;

	dialog.classList.add("hh-skill2025-wugu-dialog");
	const chrome = mountSkillWindowChrome(dialog, {
		ui,
		_status,
		title: "五谷丰登",
		desc: "",
		needHideWindow: true,
	});

	for (const child of Array.from(dialog.content.children)) {
		child.classList.add("hh-wugu-original");
	}
	buttonsWrap.classList.add("hh-wugu-buttons");

	let currentUnit = 1;
	const badgeStates = new WeakMap();

	const syncClaimedAndDesc = () => {
		const activeEv = _status?.event;
		const chooser = activeEv?.name === "chooseButton" && activeEv.dialog === dialog ? activeEv.player : activeEv?.name === "wugu" ? activeEv.target : null;
		let desc = "";
		if (chooser) {
			if (chooser === game?.me && !_status?.auto) {
				desc = "请选择一张卡牌";
			} else {
				const name = resolveSkillWindowPlayerName(chooser, { lib, get });
				if (name) desc = `等待${name}选择卡牌`;
			}
		}
		chrome.descEl.textContent = desc;
		chrome.descEl.dataset.text = desc;
		chrome.descEl.style.display = desc ? "" : "none";

		for (const btn of allCardButtons) {
			scaleCardNode(btn, currentUnit);
			const setion = btn.querySelector?.(".cardsetion");
			const removedFromPool = Array.isArray(dialog.buttons) && !dialog.buttons.includes(btn);
			if (setion || removedFromPool) {
				if (!btn.classList.contains("hh-skill2025-claimed")) btn.classList.add("hh-skill2025-claimed");
				const claimer = findPlayerByCardsetionText(setion?.textContent || "", { game, get }) || activeEv?.target || activeEv?.player || null;
				if (claimer) {
					const signature = [claimer.name, claimer.name1, claimer.name2, claimer.group, resolveSkillWindowPlayerName(claimer, { lib, get }), claimer.node?.avatar?.style?.backgroundImage, claimer.node?.avatar2?.style?.backgroundImage].join("|");
					const previous = badgeStates.get(btn);
					if (previous?.player === claimer && previous.signature === signature) continue;
					previous?.badge.remove();
					const badge = createGeneralBadgeNode(doc, claimer, { lib, get });
					badge.classList.add("is-card-claimer");
					btn.appendChild(badge);
					badgeStates.set(btn, { badge, player: claimer, signature });
				}
			}
		}
	};

	const layout = () => {
		const arena = ui?.arena || dialog.parentElement;
		const arenaW = arena?.clientWidth || view.innerWidth || 1280;
		const arenaH = arena?.clientHeight || view.innerHeight || 720;

		const total = allCardButtons.length;
		const cols = Math.min(WUGU_COLS, total);
		const rows = Math.max(1, Math.ceil(total / WUGU_COLS));
		const winStyle = rows === 1 ? 2 : 1;
		const showEx = rows >= 3;

		const designGridW = cols * NATIVE_CARD.width + Math.max(0, cols - 1) * WUGU_GAP_X;
		const designGridH = rows * NATIVE_CARD.height + Math.max(0, rows - 1) * WUGU_GAP_Y;
		const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
			winStyle,
			designContentWidth: Math.max(620, designGridW + 80),
			designContentHeight: rows >= 3 ? designGridH + 24 : 0,
		});
		currentUnit = metrics.unit;
		applySkillWindowMetricsToElement(dialog, metrics, showEx);
		syncShowButtonMetrics(dialog, metrics);

		const startY = Math.round((rows === 1 ? 170 : 70) * currentUnit);
		const gridW = designGridW * currentUnit;
		const startX = Math.round((arenaW - gridW) / 2);
		const stepX = (NATIVE_CARD.width + WUGU_GAP_X) * currentUnit;
		const stepY = (NATIVE_CARD.height + WUGU_GAP_Y) * currentUnit;

		Object.assign(buttonsWrap.style, {
			position: "absolute",
			left: `${startX}px`,
			top: `${startY}px`,
			width: `${Math.round(gridW)}px`,
			height: `${Math.round(designGridH * currentUnit)}px`,
		});

		allCardButtons.forEach((btn, idx) => {
			const c = idx % WUGU_COLS;
			const r = Math.floor(idx / WUGU_COLS);
			Object.assign(btn.style, {
				position: "absolute",
				left: `${Math.round(c * stepX)}px`,
				top: `${Math.round(r * stepY)}px`,
				margin: "0px",
			});
		});

		syncClaimedAndDesc();
	};

	layout();
	const mutation = new view.MutationObserver(syncClaimedAndDesc);
	mutation.observe(dialog.content, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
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
			dialog.classList.remove("hh-skill2025-wugu-dialog");
		},
	});
	return true;
}

function classifyGeneralDialog(dialog, { lib } = {}) {
	const children = Array.from(dialog.content?.children || []);
	// Native textbuttons are direct caption children, without a .buttons wrapper.
	const textButtons = Array.from(dialog.buttons || []);
	if (textButtons.length && textButtons.every(b => b.classList?.contains("textbutton"))) {
		return {
			kind: "text-buttons",
			allBtns: textButtons,
			buttonGroups: children.filter(child => textButtons.some(btn => child === btn || child.contains(btn))).map(container => ({ container, buttons: textButtons.filter(btn => container === btn || container.contains(btn)) })),
		};
	}
	const buttonGroups = [];
	const tdnodeContainers = [];
	const skillOptionNodes = [];

	let pendingLabel = "";
	for (const child of children) {
		if (child.classList?.contains("buttons")) {
			const btns = Array.from(child.children).filter(n => n.classList?.contains("button"));
			if (btns.length) {
				buttonGroups.push({ label: pendingLabel, container: child, buttons: btns });
			}
			pendingLabel = "";
			continue;
		}
		const tdnodes = child.classList?.contains("tdnode") ? [child] : Array.from(child.querySelectorAll?.(".tdnode") || []);
		if (tdnodes.length) {
			tdnodeContainers.push({ container: child, tdnodes });
			pendingLabel = "";
			continue;
		}
		const firstElem = child.firstElementChild ?? child.children?.[0];
		if (firstElem?.classList?.contains("pointerdiv") && (child.querySelector?.(".skill") || firstElem?.link)) {
			skillOptionNodes.push(child);
			pendingLabel = "";
			continue;
		}
		if (!child.classList?.contains("caption") && !child.classList?.contains("placeholder")) {
			const text = stripHtml(child.textContent || "");
			if (text && text.length <= 12) pendingLabel = text;
		}
	}

	if (!buttonGroups.length && (tdnodeContainers.length || skillOptionNodes.length)) {
		return { kind: "options", tdnodeContainers, skillOptionNodes };
	}

	if (buttonGroups.length && !tdnodeContainers.length && !skillOptionNodes.length) {
		const allBtns = buttonGroups.flatMap(g => g.buttons);
		// Pure virtual card conversion bar panel (USs: >= 6 suitless/numberless vcards in VCARD_BAR_NAMES)
		const allPureVCardBars =
			allBtns.length >= 6 &&
			allBtns.every(b => {
				if (!Array.isArray(b.link)) return false;
				const hasSuitOrNum = Boolean(b.link[0] || b.link[1]);
				return !hasSuitOrNum && Boolean(resolveVCardBarKey(b.link));
			});
		if (allPureVCardBars) {
			return { kind: "vcard-bars", buttonGroups, allBtns };
		}

		// Text-choice buttons (e.g. reguhuo_ally / reguhuo_betray or textbutton)
		const allTextChoiceBtns = allBtns.every(b => {
			if (b.classList.contains("textbutton")) return true;
			if (Array.isArray(b.link) && b.link[2] && !lib?.card?.[b.link[2]]) return true;
			return false;
		});
		if (allTextChoiceBtns) {
			return { kind: "text-buttons", buttonGroups, allBtns };
		}

		return { kind: "cards", buttonGroups, allBtns };
	}

	return null;
}

export function decorateSourceGeneralDialog(dialog, event, context = {}) {
	const { ui, get, lib, game, _status } = context;
	if (shouldExcludeFromGeneralSkillWindow(dialog, event, { ui, game })) return false;
	if (isWuguDialog(dialog, event)) return decorateSourceWuguDialog(dialog, event, context);
	if (states.has(dialog)) {
		states.get(dialog).layout();
		return true;
	}

	const spec = classifyGeneralDialog(dialog, { lib });
	if (!spec) return false;

	const doc = dialog.ownerDocument;
	const view = doc?.defaultView;
	if (!doc || !view) return false;

	dialog.classList.add("hh-skill2025-general-dialog", `is-${spec.kind}`);
	const choosesTargets = typeof event?.filterTarget === "function" && event?.dialog === dialog;
	const hadCanHidden = event && Object.hasOwn(event, "canHidden");
	const nativeCanHidden = event?.canHidden;
	if (choosesTargets) {
		dialog.classList.add("hh-skill2025-target-dialog");
		// The 2025 header owns visibility; native chooseButtonTarget adds its
		// separate control after dialog.open returns.
		if (event.name === "chooseButtonTarget") event.canHidden = false;
	}
	const revealVisibility = spec.kind === "cards" ? suspendSourceRevealCards(ui?.arena, spec.allBtns.map(button => button.link)) : null;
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
		child.classList.add("hh-gen-original");
	}

	let layout = () => {};
	let syncState = () => {};

	if (spec.kind === "vcard-bars") {
		const BASIC_VCARD_NAMES = new Set(["sha", "shan", "tao", "jiu", "du"]);
		const baseBtns = [];
		const trickBtns = [];
		for (const btn of spec.allBtns) {
			const barKey = resolveVCardBarKey(btn.link);
			const cardName = Array.isArray(btn.link) ? btn.link[2] : btn.link?.name || "";
			const imgPath = `assets/move-dialog/vcard-bars/${barKey || "other"}.png`;
			const url = resolveSkillAssetUrl(imgPath, { lib, doc });
			btn.classList.add("hh-skill2025-vcard-bar");
			btn.style.setProperty("--hh-vcard-bar-img", `url("${url}")`);
			btn.style.backgroundImage = `url("${url}")`;
			if (!barKey) {
				const fallbackLabel = stripHtml(get?.translation?.(cardName) || btn.textContent || cardName);
				if (fallbackLabel) btn.dataset.vcardLabel = fallbackLabel;
			} else if (btn.dataset?.vcardLabel) {
				delete btn.dataset.vcardLabel;
			}
			const isBasic = get?.type?.(cardName) === "basic" || BASIC_VCARD_NAMES.has(cardName);
			if (isBasic) baseBtns.push(btn);
			else trickBtns.push(btn);
		}
		const cols = 5;
		const baseRows = baseBtns.length ? Math.ceil(baseBtns.length / cols) : 0;
		const trickRows = trickBtns.length ? Math.ceil(trickBtns.length / cols) : 0;
		const totalRows = Math.max(1, baseRows + trickRows);
		const hasSplitGap = Boolean(baseBtns.length && trickBtns.length);
		const winStyle = totalRows <= 2 && !hasSplitGap ? 2 : 1;

		syncState = () => {
			for (const btn of spec.allBtns) {
				const selectable = btn.classList.contains("selectable") || btn.classList.contains("selected");
				btn.classList.toggle("is-disabled", !selectable && Boolean(dialog.buttons?.length));
			}
		};

		layout = () => {
			const arena = ui?.arena || dialog.parentElement;
			const arenaW = arena?.clientWidth || view.innerWidth || 1280;
			const arenaH = arena?.clientHeight || view.innerHeight || 720;
			const maxRowCols = Math.max(1, Math.min(cols, baseBtns.length || 0), Math.min(cols, trickBtns.length || 0));
			const designW = maxRowCols * 232;
			const designSplitGap = hasSplitGap ? 24 : 0;
			const designH = totalRows * 65 - 7 + designSplitGap;
			const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
				winStyle,
				designContentWidth: Math.max(680, designW + 40),
				designContentHeight: 0,
			});
			const u = metrics.unit;
			applySkillWindowMetricsToElement(dialog, metrics, false);
			syncShowButtonMetrics(dialog, metrics);

			const barW = Math.round(221 * u);
			const barH = Math.round(58 * u);
			const stepX = 232 * u;
			const stepY = 65 * u;
			const splitGapPx = Math.round(designSplitGap * u);
			const gridW = (maxRowCols - 1) * stepX + barW;
			const gridH = totalRows * stepY - 7 * u + splitGapPx;
			const startX = Math.round((arenaW - gridW) / 2);

			const scrollable = gridH > 368 * u;
			dialog.classList.toggle("is-scrollable-cards", scrollable);
			if (scrollable) {
				Object.assign(dialog.contentContainer.style, {
					top: `${Math.round(68 * u)}px`,
					height: `${Math.round(372 * u)}px`,
					overflowY: "auto",
					pointerEvents: "auto",
				});
				Object.assign(dialog.content.style, {
					height: `${Math.round(gridH + 16 * u)}px`,
				});
				dialog.style.setProperty("--hh-sw-scroll-body-height", `${Math.round(gridH + 16 * u)}px`);
			} else {
				for (const prop of ["top", "height", "overflow-y"]) {
					if (typeof dialog.contentContainer.style.removeProperty === "function") {
						dialog.contentContainer.style.removeProperty(prop);
					} else {
						delete dialog.contentContainer.style[prop];
					}
				}
				if (typeof dialog.content.style.removeProperty === "function") {
					dialog.content.style.removeProperty("height");
				} else {
					delete dialog.content.style.height;
				}
			}

			const startY = scrollable
				? Math.round(8 * u)
				: winStyle === 1
					? Math.round(120 * u)
					: Math.round(metrics.contentTop + Math.max(8 * u, (metrics.contentHeight - gridH) / 2));

			for (const g of spec.buttonGroups) {
				Object.assign(g.container.style, {
					position: "static",
					display: "contents",
				});
			}

			const placeBarGroup = (groupBtns, groupTopY) => {
				groupBtns.forEach((btn, idx) => {
					const c = idx % cols;
					const r = Math.floor(idx / cols);
					if (typeof btn.style.removeProperty === "function") {
						btn.style.removeProperty("scale");
						btn.style.removeProperty("zoom");
					} else {
						delete btn.style.scale;
						delete btn.style.zoom;
					}
					Object.assign(btn.style, {
						position: "absolute",
						left: `${Math.round(startX + c * stepX)}px`,
						top: `${Math.round(groupTopY + r * stepY)}px`,
						width: `${barW}px`,
						height: `${barH}px`,
						margin: "0px",
						pointerEvents: "auto",
					});
				});
			};

			placeBarGroup(baseBtns, startY);
			if (trickBtns.length) {
				const trickTopY = startY + (baseRows ? baseRows * stepY + splitGapPx : 0);
				placeBarGroup(trickBtns, trickTopY);
			}
			syncState();
		};
	} else if (spec.kind === "options" || spec.kind === "text-buttons") {
		const items = spec.kind === "text-buttons" ? spec.allBtns : [...spec.tdnodeContainers.flatMap(c => c.tdnodes), ...spec.skillOptionNodes.map(n => n.firstElementChild ?? n.children?.[0] ?? n)];
		items.forEach(item => {
			item.classList.add("hh-skill2025-option-btn");
			if (spec.kind === "text-buttons" && Array.isArray(item.link) && item.link[2]) {
				const label = stripHtml(get?.translation?.(item.link[2]) || item.textContent || "");
				if (label) item.dataset.optionLabel = label;
			}
		});

		const count = Math.max(1, items.length);
		const rows = count < 4 ? 1 : count < 9 ? 2 : Math.ceil(count / 3);
		const cols = rows === 1 ? count : Math.ceil(count / rows);
		const winStyle = rows > 2 ? 1 : 2;

		syncState = () => {
			const isActiveChoice = event?.dialog === dialog;
			for (const item of items) {
				const selected = item.classList.contains("bluebg") || item.classList.contains("selected");
				const disabled = item.classList.contains("disabled") || (spec.kind === "text-buttons" && isActiveChoice && !item.classList.contains("selectable") && !selected);
				item.classList.toggle("is-selected", selected);
				item.classList.toggle("is-disabled", disabled);
			}
		};

		layout = () => {
			const arena = ui?.arena || dialog.parentElement;
			const arenaW = arena?.clientWidth || view.innerWidth || 1280;
			const arenaH = arena?.clientHeight || view.innerHeight || 720;

			const optDesignW = items.some(it => (it.textContent || "").length > 14) ? 460 : 308;
			const optDesignH = 101;
			const gapX = 10;
			const gapY = 7;
			const designGridW = cols * optDesignW + Math.max(0, cols - 1) * gapX;
			const designGridH = rows * optDesignH + Math.max(0, rows - 1) * gapY;

			const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
				winStyle,
				designContentWidth: Math.max(580, designGridW + 48),
				designContentHeight: 0,
			});
			const u = metrics.unit;
			applySkillWindowMetricsToElement(dialog, metrics, false);
			syncShowButtonMetrics(dialog, metrics);

			const btnW = Math.round(optDesignW * u);
			const btnH = Math.round(optDesignH * u);
			const stepX = (optDesignW + gapX) * u;
			const stepY = (optDesignH + gapY) * u;
			const gridW = (cols - 1) * stepX + btnW;
			const gridH = (rows - 1) * stepY + btnH;
			const startX = Math.round((arenaW - gridW) / 2);

			const scrollable = rows > 3 && gridH > 368 * u;
			dialog.classList.toggle("is-scrollable-cards", scrollable);
			if (scrollable) {
				Object.assign(dialog.contentContainer.style, {
					top: `${Math.round(68 * u)}px`,
					height: `${Math.round(372 * u)}px`,
					overflowY: "auto",
					pointerEvents: "auto",
				});
				Object.assign(dialog.content.style, {
					height: `${Math.round(gridH + 16 * u)}px`,
				});
				dialog.style.setProperty("--hh-sw-scroll-body-height", `${Math.round(gridH + 16 * u)}px`);
			} else {
				for (const prop of ["top", "height", "overflow-y"]) {
					if (typeof dialog.contentContainer.style.removeProperty === "function") {
						dialog.contentContainer.style.removeProperty(prop);
					} else {
						delete dialog.contentContainer.style[prop];
					}
				}
				if (typeof dialog.content.style.removeProperty === "function") {
					dialog.content.style.removeProperty("height");
				} else {
					delete dialog.content.style.height;
				}
			}

			const startY = scrollable
				? Math.round(8 * u)
				: Math.round(metrics.contentTop + Math.max(6 * u, (metrics.contentHeight - gridH) / 2));

			for (const host of [...(spec.buttonGroups?.map(g => g.container) || []), ...(spec.tdnodeContainers?.map(c => c.container) || []), ...(spec.skillOptionNodes || [])]) {
				if (!items.includes(host)) {
					host.classList.add("hh-gen-option-host");
					Object.assign(host.style, {
						position: "static",
						display: "contents",
					});
				}
			}

			items.forEach((item, idx) => {
				const c = idx % cols;
				const r = Math.floor(idx / cols);
				if (typeof item.style.removeProperty === "function") {
					item.style.removeProperty("scale");
					item.style.removeProperty("zoom");
				} else {
					delete item.style.scale;
					delete item.style.zoom;
				}
				Object.assign(item.style, {
					position: "absolute",
					left: `${Math.round(startX + c * stepX)}px`,
					top: `${Math.round(startY + r * stepY)}px`,
					width: `${btnW}px`,
					height: `${btnH}px`,
					fontSize: `${Math.max(13, Math.round((optDesignW > 320 ? 22 : 34) * u))}px`,
					margin: "0px",
					pointerEvents: "auto",
				});
			});
			syncState();
		};
	} else if (spec.kind === "cards") {
		const groupTitles = spec.buttonGroups.map(g => {
			if (!g.label || spec.buttonGroups.length === 1) return null;
			const tNode = createAreaTitleNode(doc, g.label);
			chrome.stage.appendChild(tNode);
			return tNode;
		});

		for (const btn of spec.allBtns) {
			if (btn.classList.contains("blank") || (!btn.link && !btn.innerHTML.trim() && !btn.style.backgroundImage)) {
				btn.classList.add("hh-skill2025-facedown-btn");
			}
		}

		let currentUnit = 1;
		syncState = () => {
			const isChoosing = event?.dialog === dialog && /^(choose|discard|gain)/.test(String(event?.name || ""));
			for (const btn of spec.allBtns) {
				scaleCardNode(btn, currentUnit);
				const selectable = btn.classList.contains("selectable") || btn.classList.contains("selected");
				btn.classList.toggle("hh-skill2025-unselectable", Boolean(isChoosing && !selectable));
			}
		};

		layout = () => {
			const arena = ui?.arena || dialog.parentElement;
			const arenaW = arena?.clientWidth || view.innerWidth || 1280;
			const arenaH = arena?.clientHeight || view.innerHeight || 720;

			const maxColsPerRow = 7;
			const visualRows = [];
			spec.buttonGroups.forEach((g, gIdx) => {
				const hasLabel = Boolean(groupTitles[gIdx]);
				const chunks = [];
				for (let i = 0; i < g.buttons.length; i += maxColsPerRow) {
					chunks.push(g.buttons.slice(i, i + maxColsPerRow));
				}
				chunks.forEach((chunk, cIdx) => {
					visualRows.push({
						group: g,
						titleNode: cIdx === 0 ? groupTitles[gIdx] : null,
						hasLabelOffset: hasLabel,
						buttons: chunk,
					});
				});
			});

			const rowCount = Math.max(1, visualRows.length);
			const winStyle = rowCount === 1 ? 2 : 1;
			const showEx = false;

			const widestCols = Math.max(1, ...visualRows.map(r => r.buttons.length));
			const hasAnyLabel = visualRows.some(r => r.hasLabelOffset);
			const designGap = rowCount === 1 && widestCols <= 7 ? 38 : 13;
			const designRowW = (hasAnyLabel ? 56 : 0) + widestCols * NATIVE_CARD.width + Math.max(0, widestCols - 1) * designGap;
			const designRowGap = 8;
			const designTotalH = rowCount * NATIVE_CARD.height + Math.max(0, rowCount - 1) * designRowGap;

			const metrics = computeSkillWindowMetrics(arenaW, arenaH, {
				winStyle,
				designContentWidth: Math.max(540, designRowW + 40),
				designContentHeight: 0,
			});
			currentUnit = metrics.unit;
			applySkillWindowMetricsToElement(dialog, metrics, showEx);
			syncShowButtonMetrics(dialog, metrics);
			if (choosesTargets) dialog.style.setProperty("--hh-sw-choice-width", `${Math.round(Math.min(arenaW - 16, Math.max(420, designRowW + 100) * currentUnit))}px`);

			for (const g of spec.buttonGroups) {
				Object.assign(g.container.style, {
					position: "static",
					display: "contents",
				});
			}

			const cardW = NATIVE_CARD.width * currentUnit;
			const cardH = NATIVE_CARD.height * currentUnit;
			const gapX = designGap * currentUnit;
			const stepX = cardW + gapX;
			const stepY = (NATIVE_CARD.height + designRowGap) * currentUnit;

			const startY = rowCount === 1 ? Math.round(180 * currentUnit) : Math.round(70 * currentUnit);

			// Clip 3+ card rows strictly inside bg-big's inner content band [68*u, 440*u]
			const scrollable = rowCount >= 3;
			dialog.classList.toggle("is-scrollable-cards", scrollable);
			if (scrollable) {
				Object.assign(dialog.contentContainer.style, {
					top: `${Math.round(68 * currentUnit)}px`,
					height: `${Math.round(372 * currentUnit)}px`,
					overflowY: "auto",
					pointerEvents: "auto",
				});
				Object.assign(dialog.content.style, {
					height: `${Math.round((designTotalH + 18) * currentUnit)}px`,
				});
				dialog.style.setProperty("--hh-sw-scroll-body-height", `${Math.round((designTotalH + 18) * currentUnit)}px`);
			} else {
				for (const prop of ["top", "height", "overflow-y"]) {
					if (typeof dialog.contentContainer.style.removeProperty === "function") {
						dialog.contentContainer.style.removeProperty(prop);
					} else {
						delete dialog.contentContainer.style[prop];
					}
				}
				if (typeof dialog.content.style.removeProperty === "function") {
					dialog.content.style.removeProperty("height");
				} else {
					delete dialog.content.style.height;
				}
			}

			visualRows.forEach((vRow, rIdx) => {
				const rowY = scrollable ? Math.round(6 * currentUnit + rIdx * stepY) : Math.round(startY + rIdx * stepY);
				const labelOff = vRow.hasLabelOffset ? 56 * currentUnit : 0;
				const rowCardsW = vRow.buttons.length * cardW + Math.max(0, vRow.buttons.length - 1) * gapX;
				const totalW = labelOff + rowCardsW;
				const rowLeft = Math.round((arenaW - totalW) / 2);

				if (vRow.titleNode) {
					Object.assign(vRow.titleNode.style, {
						left: `${rowLeft}px`,
						top: `${Math.round((scrollable ? 68 * currentUnit : 0) + rowY + 5 * currentUnit)}px`,
						width: `${Math.round(44 * currentUnit)}px`,
						height: `${Math.round(160 * currentUnit)}px`,
						display: scrollable ? "none" : "",
					});
				}

				const cardsX = Math.round(rowLeft + labelOff);
				vRow.buttons.forEach((btn, cIdx) => {
					Object.assign(btn.style, {
						position: "absolute",
						left: `${Math.round(cardsX + cIdx * stepX)}px`,
						top: `${rowY}px`,
						margin: "0px",
						pointerEvents: "auto",
					});
				});
			});

			syncState();
		};
	}

	layout();
	const mutation = new view.MutationObserver(() => syncState());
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
			revealVisibility?.dispose();
			if (choosesTargets && event.name === "chooseButtonTarget" && event.canHidden === false) {
				if (hadCanHidden) event.canHidden = nativeCanHidden;
				else delete event.canHidden;
			}
			unmountSkillWindowChrome(dialog);
			dialog.classList.remove("hh-skill2025-general-dialog", `is-${spec.kind}`, "is-scrollable-cards", "hh-skill2025-target-dialog");
			if (typeof dialog.style.removeProperty === "function") dialog.style.removeProperty("--hh-sw-choice-width");
			else delete dialog.style["--hh-sw-choice-width"];
		},
	});
	return true;
}

export function closeSourceGeneralDialog(dialog) {
	states.get(dialog)?.cleanup();
	states.delete(dialog);
}
