// Core 2025 SkillWindow (rki / Z2i / yxt / qLt / wns) layout and chrome ported from main.js.

export const DESIGN_STAGE = Object.freeze({
	width: 1750,
	bestWidth: 1650,
	height: 750,
	bottomReserve: 205,
});

export const NATIVE_CARD = Object.freeze({
	width: 126,
	height: 174,
	slotWidth: 122,
	slotHeight: 169,
	legacyWidth: 108,
	legacyHeight: 150,
});

export const WIN_STYLES = Object.freeze({
	1: Object.freeze({
		style: 1,
		bg: "bg-big",
		bgHalfWidth: 873,
		panelHeight: 545,
		bgY: 0,
		bgTexHeight: 495,
		titleOffset: 0,
		exHeight: 371,
		contentTop: 63,
		contentHeight: 400,
		topCardY: 70,
		bottomCardY: 250,
		windowY: 0,
	}),
	2: Object.freeze({
		style: 2,
		bg: "bg-small",
		bgHalfWidth: 874,
		panelHeight: 545,
		bgY: 56,
		bgTexHeight: 415,
		titleOffset: 45,
		exHeight: 300,
		contentTop: 108,
		contentHeight: 300,
		topCardY: 171,
		bottomCardY: 171,
		windowY: 0,
	}),
	3: Object.freeze({
		style: 3,
		bg: "bg-decide",
		bgHalfWidth: 722,
		panelHeight: 545,
		bgY: 92,
		bgTexHeight: 352,
		titleOffset: 70,
		exHeight: 250,
		contentTop: 133,
		contentHeight: 250,
		topCardY: 171,
		bottomCardY: 171,
		windowY: 0,
	}),
	4: Object.freeze({
		style: 4,
		bg: "bg-big",
		bgHalfWidth: 873,
		panelHeight: 545,
		bgY: 0,
		bgTexHeight: 495,
		titleOffset: 0,
		exHeight: 371,
		contentTop: 63,
		contentHeight: 400,
		topCardY: 70,
		bottomCardY: 250,
		windowY: 60,
	}),
});

export const COUNTRY_BAR_COLORS = Object.freeze({
	wei: "#1A466FCC",
	shu: "#804113CC",
	wu: "#114D0ACC",
	jin: "#401864CC",
	qun: "#656565CC",
	shen: "#656565CC",
	ye: "#401864CC",
});

export const EQUIP_SLOT_NAMES = Object.freeze(["武器", "防具", "防御马", "进攻马", "宝物"]);
export const JUDGE_SLOT_NAMES = Object.freeze(["闪电", "乐不思蜀", "兵粮寸断"]);

export const VCARD_BAR_NAMES = new Set([
	"sha", "sha_fire", "sha_thunder", "sha_ice", "shan", "tao", "jiu",
	"guohe", "shunshou", "wuzhong", "juedou", "nanman", "wanjian", "taoyuan",
	"wugu", "wuxie", "huogong", "tiesuo", "jiedao", "lebu", "bingliang",
	"shandian", "shuiyanqijun", "chuqibuyi", "dongzhuxianji", "zhijizhibi",
	"yuanjiao", "yiyi", "suijiyingbian",
	"chiling", "lianjunshenyan", "lulitongxin", "mantianguohai", "shengsiyugong",
	"tongzhougongji", "xiongdiqixin", "yihuajiemu", "yuanjun", "quanjiu",
	"xujiu", "tunliang", "langguzhiji", "leigongzhuwo", "piliche",
	"sadouchengbing", "liaoyuanzhihuo", "luojingxiashi", "nishuixingzhou",
	"younantongdang",
]);

export function resolveSkillAssetUrl(relativePath, { lib, doc } = {}) {
	const raw = `${lib?.assetURL || ""}extension/HH优化/${String(relativePath || "").replace(/^\/+/, "")}`;
	const base = doc?.baseURI || globalThis.location?.href;
	if (base) {
		try {
			return new URL(raw, base).href;
		} catch {
			// Fall back to relative extension path when URL resolution is unavailable.
		}
	}
	return raw;
}

export function stripHtml(value) {
	return String(value ?? "")
		.replace(/<[^>]*>/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

export function computeSkillWindowMetrics(arenaWidth, arenaHeight, { winStyle = 1, designContentWidth = 900, designContentHeight = 0, windowYOffset = 0, isSpectator = false, minUnit = 0.34, maxUnit = 1.15 } = {}) {
	const w = Math.max(240, Number(arenaWidth) || 1280);
	const h = Math.max(200, Number(arenaHeight) || 720);
	const spec = WIN_STYLES[winStyle] || WIN_STYLES[1];
	const neededWidth = Math.max(320, designContentWidth + 32);
	const effectivePanelDesignH = Math.max(spec.bgTexHeight + spec.bgY, designContentHeight ? spec.contentTop + designContentHeight + 38 : 0);
	const unitByHeight = h / DESIGN_STAGE.height;
	const unitByPanelFit = (h - 12) / Math.max(260, effectivePanelDesignH);
	const unitByWidth = (w - 16) / neededWidth;
	const unit = Math.max(Math.min(minUnit, unitByPanelFit, unitByWidth), Math.min(maxUnit, unitByHeight, unitByPanelFit, unitByWidth));

	const extraDesignH = Math.max(0, designContentHeight - spec.contentHeight);
	const panelHeight = (spec.panelHeight + extraDesignH) * unit;
	const bgTop = spec.bgY * unit;
	const bgHeight = (spec.bgTexHeight + extraDesignH) * unit;
	const exTop = 60 * unit;
	const exHeight = (spec.exHeight + extraDesignH) * unit;
	const bottomReserve = Math.max(DESIGN_STAGE.bottomReserve * unit, (h * DESIGN_STAGE.bottomReserve) / DESIGN_STAGE.height);
	const rawTop = h - (spec.panelHeight + extraDesignH - spec.windowY - windowYOffset) * unit - bottomReserve;
	const maxTop = Math.max(0, h - bgTop - bgHeight - (isSpectator ? 46 * unit : 4));
	const panelTop = Math.round(Math.max(-bgTop + 2, Math.min(rawTop, maxTop)));
	const bgHalfWidth = Math.ceil(Math.max(w * 0.502, spec.bgHalfWidth * unit) + 2);
	const titleTop = Math.round((33 + spec.titleOffset + 15) * unit);
	const contentTop = Math.round(spec.contentTop * unit);
	const contentHeight = Math.round((spec.contentHeight + extraDesignH) * unit);
	const cardWidth = NATIVE_CARD.width * unit;
	const cardHeight = NATIVE_CARD.height * unit;
	const btnTop = Math.round(478 * unit);
	const descTop = Math.round(isSpectator ? (spec.bgY + spec.bgTexHeight + extraDesignH + 6) * unit : (spec.bgY + spec.bgTexHeight + extraDesignH - 36) * unit);
	const timerTop = Math.round((spec.bgY + spec.bgTexHeight + extraDesignH + 31) * unit);
	const timerWidth = Math.round(Math.min(w - 32, 748 * unit));
	const timerHeight = Math.max(6, Math.round(15 * unit));
	const showBtnLeft = Math.round(Math.max(12, Math.min(90 * unit, w - 156 * unit)));
	const showBtnTop = Math.round(Math.max(48, Math.min(h - 300 * unit, h - 70 * unit)));

	return {
		arenaWidth: w,
		arenaHeight: h,
		winStyle: spec.style,
		bgName: spec.bg,
		bgHalfWidth,
		unit,
		panelTop,
		panelHeight: Math.round(panelHeight),
		bgTop: Math.round(bgTop),
		bgHeight: Math.round(bgHeight),
		exTop: Math.round(exTop),
		exHeight: Math.round(exHeight),
		titleTop,
		contentTop,
		contentHeight,
		cardWidth,
		cardHeight,
		btnTop,
		topCardY: Math.round(spec.topCardY * unit),
		bottomCardY: Math.round(spec.bottomCardY * unit),
		descTop,
		timerTop,
		timerWidth,
		timerHeight,
		showBtnLeft,
		showBtnTop,
	};
}

export function resolveSkillWindowTitle(event, dialog, { get, lib } = {}) {
	if (dialog?.dataset?.hhWindowTitle) return dialog.dataset.hhWindowTitle;
	const translate = id => {
		if (!id) return "";
		const cleanId = String(id).replace(/_(?:backup|cost|awake|clear|sort|info|select|choose)$/, "");
		for (const candidate of [id, cleanId]) {
			const raw = get?.translation?.(candidate) ?? lib?.translate?.[candidate];
			if (typeof raw === "string" && raw && raw !== candidate) {
				const text = stripHtml(raw);
				if (text && text.length <= 14) return text;
			}
		}
		return "";
	};

	const seen = new Set();
	for (let cur = event; cur && !seen.has(cur); cur = cur.getParent?.() || cur.parent) {
		seen.add(cur);
		if (cur.skill) {
			const t = translate(cur.skill);
			if (t) return t;
		}
		if (cur.card?.name) {
			const nature = cur.card.nature ? translate(cur.card.nature) : "";
			const cardName = translate(cur.card.name);
			if (cardName) return (nature + cardName).slice(0, 14);
		}
		if (cur.name && (lib?.skill?.[cur.name] || lib?.card?.[cur.name])) {
			const t = translate(cur.name);
			if (t) return t;
		}
		if (/^(phase|game|loop)/.test(cur.name || "")) break;
	}

	const captionNode = dialog?.content ? Array.from(dialog.content.children).find(n => n.classList?.contains("caption") || n.classList?.contains("text")) : dialog?.$caption;
	const captionText = stripHtml(captionNode?.textContent || event?.prompt || "");
	if (captionText) {
		const head = captionText.split(/[：:，,。！？(（\n]/)[0].trim();
		if (head && head.length <= 10 && !/^(请选择|选择|请弃置|弃置|获得|请点击|拖动|拖拽|是否)/.test(head)) {
			return head;
		}
		if (captionText.includes("五谷丰登")) return "五谷丰登";
		if (captionText.includes("顺手牵羊")) return "顺手牵羊";
		if (captionText.includes("过河拆桥")) return "过河拆桥";
	}

	if (event?.name === "chooseToCompare" || event?.name === "chooseToCompareMultiple") return "拼点";
	if (event?.name === "discardPlayerCard") return "弃置卡牌";
	if (event?.name === "gainPlayerCard") return "获得卡牌";
	if (event?.name === "choosePlayerCard") return "选择卡牌";
	if (event?.list?.some?.(item => String(item?.[0] || "").includes("牌堆顶"))) return "观星";
	if (event?.name === "chooseToMove" || event?.name === "chooseToMove_new") return "调整牌序";
	return captionText && captionText.length <= 8 ? captionText : "选择";
}

export function resolveSkillWindowDesc(event, dialog, { get, lib, game, isSelf = true } = {}) {
	if (dialog?.dataset?.hhWindowDesc !== undefined) return dialog.dataset.hhWindowDesc;
	const playerName = player => resolveSkillWindowPlayerName(player, { lib, get });
	if (!isSelf && event?.player) {
		const actor = playerName(event.player);
		if (event.name === "chooseToMove" || event.name === "chooseToMove_new") {
			return actor ? `${actor}正在排列卡牌` : "正在排列卡牌";
		}
		return actor ? `${actor}正在选择卡牌` : "";
	}
	if (event?.prompt2) {
		const p2 = stripHtml(event.prompt2);
		if (p2 && p2.length <= 36) return p2;
	}
	const rawPrompt = stripHtml(event?.prompt || Array.from(dialog?.content?.children || []).find(n => n.classList?.contains("caption"))?.textContent || "");
	if (rawPrompt) {
		const parts = rawPrompt.split(/[：:]/);
		const body = (parts.length > 1 ? parts.slice(1).join("：") : rawPrompt).trim();
		if (body && body.length <= 42) return body;
	}
	if (event?.target && ["choosePlayerCard", "discardPlayerCard", "gainPlayerCard"].includes(event.name)) {
		const targetName = playerName(event.target);
		const range = get?.select ? get.select(event.selectButton ?? 1) : [1, 1];
		const count = range[0] === range[1] ? range[0] : range[1];
		if (event.name === "discardPlayerCard") {
			return range[0] !== range[1] && Number.isFinite(count) ? `选择弃置至多${count}张${targetName}的卡牌` : `选择弃置${count > 1 ? count : "一"}张${targetName}的卡牌`;
		}
		if (event.name === "gainPlayerCard") {
			return `选择获得${count > 1 ? count : "一"}张${targetName}的卡牌`;
		}
		return `请选择${count > 1 ? count : "一"}张${targetName}的卡牌`;
	}
	if (event?.name === "chooseToMove" || event?.name === "chooseToMove_new") {
		return "拖拽调整卡牌在牌堆中的位置";
	}
	return "";
}

export function createAreaTitleNode(doc, text, { horizontal = false } = {}) {
	const node = doc.createElement("div");
	node.className = `hh-skill2025-area-title ${horizontal ? "is-horizontal" : "is-vertical"}`;
	const clean = stripHtml(text);
	if (clean.length > 4) node.classList.add("is-long");
	const span = doc.createElement("span");
	span.className = "hh-skill2025-area-title-text";
	span.textContent = clean;
	node.appendChild(span);
	return node;
}

export function createCardSlotNode(doc, label = "", extraClass = "") {
	const slot = doc.createElement("div");
	slot.className = `hh-skill2025-slot${extraClass ? ` ${extraClass}` : ""}`;
	if (label) {
		const text = doc.createElement("div");
		text.className = "hh-skill2025-slot-label";
		text.textContent = label;
		slot.appendChild(text);
	}
	return slot;
}

export function resolvePlayerAvatarUrl(player, { lib } = {}) {
	const { character, avatar: avatarNode } = getGeneralBadgeSubject(player);
	const bg = avatarNode?.style?.backgroundImage;
	if (bg && bg !== "none") return bg;
	if (character && lib?.assetURL !== undefined) {
		return `url("${lib.assetURL}image/character/${character}.jpg")`;
	}
	return "";
}

function getGeneralBadgeSubject(player) {
	const publicName = typeof player?.name === "string" ? player.name : "";
	if (/^unknown(?:\d+)?$/.test(publicName)) return { character: publicName, avatar: null };
	const character = publicName || player?.name1 || player?.name2 || "";
	const avatar = character === player?.name2 && character !== player?.name1 ? player?.node?.avatar2 : player?.node?.avatar;
	return { character, avatar };
}

export function resolveSkillWindowPlayerName(player, { lib, get } = {}) {
	if (!player) return "";
	if (player._tempTranslate) return stripHtml(player._tempTranslate);
	const { character } = getGeneralBadgeSubject(player);
	if (character) {
		const name = stripHtml(get?.slimNameHorizontal?.(character) || get?.slimName?.(character) || lib?.translate?.[`${character}_ab`] || lib?.translate?.[character] || get?.translation?.(character));
		if (name && name !== character) return name;
	}
	return stripHtml(player.getName?.() || player.label || get?.translation?.(player) || character);
}

export function createGeneralBadgeNode(doc, player, { lib, get, stateText = "" } = {}) {
	const badge = doc.createElement("div");
	badge.className = "hh-skill2025-gen-badge";
	const frame = doc.createElement("div");
	frame.className = "hh-skill2025-gen-frame";
	const head = doc.createElement("div");
	head.className = "hh-skill2025-gen-head";
	const { character, avatar } = getGeneralBadgeSubject(player);
	if (avatar?.style?.backgroundImage && avatar.style.backgroundImage !== "none") {
		head.style.backgroundImage = avatar.style.backgroundImage;
	} else if (character && typeof head.setBackground === "function") {
		// The native resolver also handles skins, aliases, extensions and DB images.
		head.setBackground(character, "character");
	} else {
		const avatarBg = resolvePlayerAvatarUrl(player, { lib });
		if (avatarBg) head.style.backgroundImage = avatarBg;
	}
	head.style.backgroundSize = "cover";
	head.style.backgroundPosition = "center 20%";
	const nameBg = doc.createElement("div");
	nameBg.className = "hh-skill2025-gen-namebg";
	const nameBar = doc.createElement("div");
	nameBar.className = "hh-skill2025-gen-namebar";
	const group = player?.group || "qun";
	nameBg.style.backgroundColor = COUNTRY_BAR_COLORS[group] || COUNTRY_BAR_COLORS.qun;
	nameBar.textContent = resolveSkillWindowPlayerName(player, { lib, get });
	nameBar.style.setProperty("--hh-sw-name-stroke", ({ wei: "#d7ecff", shu: "#f2edd8", wu: "#e3fed8", qun: "#eae7e7", shen: "#a8a5a5", jin: "#f1daf4" })[group] || "#a8a5a5");
	// Pki draws its opaque frame first, then the portrait, tinted strip and text.
	badge.append(frame, head, nameBg, nameBar);
	if (stateText) {
		const state = doc.createElement("div");
		state.className = "hh-skill2025-gen-state";
		state.textContent = stateText;
		badge.appendChild(state);
	}
	return badge;
}

export function getEquipmentSlotIndex(card, { get } = {}) {
	if (!card) return 0;
	const subtype = get?.subtype?.(card) || card?.subtype || "";
	if (subtype === "equip1") return 0;
	if (subtype === "equip2") return 1;
	if (subtype === "equip3") return 2;
	if (subtype === "equip4") return 3;
	if (subtype === "equip5" || subtype === "equip6") return 4;
	return 0;
}

export function getJudgeSlotIndex(card) {
	if (!card) return 0;
	const name = card.viewAs || card.name || "";
	if (name.includes("shandian") || name.includes("fulei")) return 0;
	if (name.includes("lebu")) return 1;
	if (name.includes("bingliang") || name.includes("caomu")) return 2;
	return -1;
}

export function resolveVCardBarKey(link) {
	if (!link) return null;
	const name = Array.isArray(link) ? link[2] : link.name || String(link);
	const nature = Array.isArray(link) ? link[3] : link.nature;
	if (!name) return null;
	if (name === "sha" && nature) {
		const first = Array.isArray(nature) ? nature[0] : String(nature).split("|")[0];
		if (["fire", "thunder", "ice"].includes(first)) return `sha_${first}`;
	}
	if (VCARD_BAR_NAMES.has(name)) return name;
	return null;
}

export function applySkillWindowMetricsToElement(element, metrics, showEx = false) {
	element.dataset.winStyle = String(metrics.winStyle);
	element.classList.toggle("hh-skill2025-has-ex", Boolean(showEx));
	const props = {
		"--hh-sw-unit": String(metrics.unit),
		"--hh-sw-top": `${metrics.panelTop}px`,
		"--hh-sw-height": `${metrics.panelHeight}px`,
		"--hh-sw-bg-top": `${metrics.bgTop}px`,
		"--hh-sw-bg-height": `${metrics.bgHeight}px`,
		"--hh-sw-bg-half-width": `${metrics.bgHalfWidth || Math.ceil(metrics.arenaWidth * 0.502 + 2)}px`,
		"--hh-sw-ex-top": `${metrics.exTop}px`,
		"--hh-sw-ex-height": `${metrics.exHeight}px`,
		"--hh-sw-title-top": `${metrics.titleTop}px`,
		"--hh-sw-content-top": `${metrics.contentTop}px`,
		"--hh-sw-content-height": `${metrics.contentHeight}px`,
		"--hh-sw-card-width": `${metrics.cardWidth}px`,
		"--hh-sw-card-height": `${metrics.cardHeight}px`,
		"--hh-sw-btn-top": `${metrics.btnTop || Math.round(478 * metrics.unit)}px`,
		"--hh-sw-desc-top": `${metrics.descTop}px`,
		"--hh-sw-timer-top": `${metrics.timerTop}px`,
		"--hh-sw-timer-width": `${metrics.timerWidth}px`,
		"--hh-sw-timer-height": `${metrics.timerHeight}px`,
		"--hh-sw-show-left": `${metrics.showBtnLeft}px`,
		"--hh-sw-show-top": `${metrics.showBtnTop}px`,
	};
	for (const [k, v] of Object.entries(props)) {
		element.style.setProperty(k, v);
	}
	syncArenaSkillWindowState(element.parentElement);
}

export function scaleCardNode(card, unit) {
	if (!card?.style) return;
	const usesNativeCardSize =
		card.classList?.contains("hh-original-card") ||
		card.classList?.contains("hh-skill2025-facedown-btn") ||
		card.classList?.contains("card");
	const baseW = usesNativeCardSize && card.dataset?.hhLegacyCard !== "true" ? NATIVE_CARD.width : NATIVE_CARD.legacyWidth;
	const scale = (NATIVE_CARD.width * unit) / baseW;
	if (typeof card.style.removeProperty === "function") card.style.removeProperty("zoom");
	else delete card.style.zoom;
	card.style.scale = String(scale);
	card.style.transformOrigin = "0 0";
	if (card.copy?.style) {
		card.copy.style.scale = String(scale);
		card.copy.style.transformOrigin = "0 0";
	}
	return scale;
}

const chromeStates = new WeakMap();
const activeChromeDialogs = new Set();

export function syncArenaSkillWindowState(arena) {
	if (!arena?.classList) return;
	let hasVisibleInteractive = false;
	let hasVisibleDesc = false;
	let activeUnit = null;
	for (const dialog of Array.from(activeChromeDialogs)) {
		const state = chromeStates.get(dialog);
		if (!state || !dialog.isConnected) {
			activeChromeDialogs.delete(dialog);
			continue;
		}
		if (typeof arena.contains === "function" && !arena.contains(dialog)) continue;
		if (dialog.classList.contains("hh-skill2025-mark-view") || state.collapsed) continue;
		hasVisibleInteractive = true;
		if (state.descEl?.textContent) hasVisibleDesc = true;
		const unit = dialog.style?.getPropertyValue?.("--hh-sw-unit");
		if (unit) activeUnit = unit;
	}
	arena.classList.toggle("hh-skill2025-active", hasVisibleInteractive);
	arena.classList.toggle("hh-skill2025-has-desc", hasVisibleDesc);
	if (activeUnit) {
		arena.style?.setProperty?.("--hh-sw-active-unit", activeUnit);
	} else if (typeof arena.style?.removeProperty === "function") {
		arena.style.removeProperty("--hh-sw-active-unit");
	}
}

export function mountSkillWindowChrome(dialog, { ui, _status, title = "", desc = "", needHideWindow = true, onToggleCollapse = null } = {}) {
	let state = chromeStates.get(dialog);
	const doc = dialog.ownerDocument;
	if (!state) {
		dialog.classList.add("hh-skill2025-window");

		const bg = doc.createElement("div");
		bg.className = "hh-skill2025-bg";
		bg.setAttribute("aria-hidden", "true");
		const bgLeft = doc.createElement("div");
		bgLeft.className = "hh-skill2025-bg-half is-left";
		const bgRight = doc.createElement("div");
		bgRight.className = "hh-skill2025-bg-half is-right";
		const bgEx = doc.createElement("div");
		bgEx.className = "hh-skill2025-bg-ex";
		bg.append(bgLeft, bgRight, bgEx);

		const header = doc.createElement("div");
		header.className = "hh-skill2025-header";
		const titleEl = doc.createElement("span");
		titleEl.className = "hh-skill2025-title";
		titleEl.dataset.text = title;
		titleEl.textContent = title;
		const hideBtn = doc.createElement("button");
		hideBtn.type = "button";
		hideBtn.className = "hh-skill2025-hide-btn";
		hideBtn.setAttribute("aria-label", "隐藏弹窗");
		header.append(titleEl, hideBtn);

		const stage = doc.createElement("div");
		stage.className = "hh-skill2025-stage";

		const descEl = doc.createElement("div");
		descEl.className = "hh-skill2025-desc";

		const timerEl = doc.createElement("div");
		timerEl.className = "hh-skill2025-timer";
		timerEl.hidden = true;
		const timerFill = doc.createElement("div");
		timerFill.className = "hh-skill2025-timer-fill";
		const timerLight = doc.createElement("div");
		timerLight.className = "hh-skill2025-timer-light";
		timerEl.append(timerFill, timerLight);

		const showBtn = doc.createElement("button");
		showBtn.type = "button";
		showBtn.className = "hh-skill2025-show-btn";
		showBtn.textContent = "显示弹窗";
		showBtn.setAttribute("aria-label", "显示弹窗");
		showBtn.hidden = true;

		if (typeof dialog.insertBefore === "function") {
			dialog.insertBefore(bg, dialog.firstChild);
		} else {
			dialog.appendChild(bg);
		}
		dialog.append(stage, header, descEl, timerEl);

		state = {
			dialog,
			bg,
			bgEx,
			header,
			titleEl,
			hideBtn,
			stage,
			descEl,
			timerEl,
			timerFill,
			timerLight,
			showBtn,
			collapsed: false,
			setTimerFraction(fraction) {
				if (fraction === null || fraction === undefined) {
					timerEl.hidden = true;
					return;
				}
				const clamped = Math.max(0, Math.min(1, Number(fraction) || 0));
				timerEl.hidden = false;
				timerFill.style.transform = `scaleX(${clamped})`;
				timerLight.style.left = `${(clamped * 100).toFixed(2)}%`;
				timerLight.style.visibility = clamped > 0.01 ? "visible" : "hidden";
			},
			setCollapsed(next) {
				const collapsed = Boolean(next);
				if (state.collapsed === collapsed) return;
				state.collapsed = collapsed;
				dialog.classList.toggle("hh-skill2025-collapsed", collapsed);
				hideBtn.setAttribute("aria-expanded", String(!collapsed));
				const host = ui?.arena || dialog.parentElement || doc.body;
				if (collapsed) {
					if (showBtn.parentElement !== host) host.appendChild(showBtn);
					showBtn.hidden = false;
				} else {
					showBtn.hidden = true;
				}
				syncArenaSkillWindowState(ui?.arena || dialog.parentElement);
				onToggleCollapse?.(collapsed);
			},
		};

		const swallow = event => {
			event.stopPropagation();
			if (_status) _status.clicked = false;
		};
		hideBtn.addEventListener("click", event => {
			swallow(event);
			state.setCollapsed(true);
		});
		showBtn.addEventListener("click", event => {
			swallow(event);
			state.setCollapsed(false);
		});
		for (const type of ["mousedown", "touchstart", "touchend"]) {
			hideBtn.addEventListener(type, e => e.stopPropagation(), { passive: true });
			showBtn.addEventListener(type, e => e.stopPropagation(), { passive: true });
		}
		chromeStates.set(dialog, state);
		if (!dialog.classList.contains("hh-skill2025-mark-view")) {
			activeChromeDialogs.add(dialog);
		}
	}

	state.titleEl.textContent = title;
	state.titleEl.dataset.text = title;
	state.hideBtn.style.display = needHideWindow ? "" : "none";
	state.descEl.textContent = desc || "";
	state.descEl.dataset.text = desc || "";
	state.descEl.style.display = desc ? "" : "none";
	syncArenaSkillWindowState(ui?.arena || dialog.parentElement);
	return state;
}

export function syncShowButtonMetrics(dialog, metrics) {
	const state = chromeStates.get(dialog);
	if (!state) return;
	state.showBtn.style.setProperty("--hh-sw-unit", String(metrics.unit));
	state.showBtn.style.left = `${metrics.showBtnLeft}px`;
	state.showBtn.style.top = `${metrics.showBtnTop}px`;
}

export function getSkillWindowChrome(dialog) {
	return chromeStates.get(dialog) || null;
}

export function unmountSkillWindowChrome(dialog) {
	const state = chromeStates.get(dialog);
	if (!state) return;
	const arena = state.showBtn.parentElement || dialog.parentElement;
	activeChromeDialogs.delete(dialog);
	state.showBtn.remove();
	state.bg.remove();
	state.header.remove();
	state.stage.remove();
	state.descEl.remove();
	state.timerEl.remove();
	dialog.classList.remove("hh-skill2025-window", "hh-skill2025-collapsed", "hh-skill2025-has-ex");
	chromeStates.delete(dialog);
	syncArenaSkillWindowState(arena);
}
