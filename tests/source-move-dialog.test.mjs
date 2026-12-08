import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import test from "node:test";
import { domFixture } from "./helpers/catalog-dom.mjs";
import { decodeKillCombo, loadSpine4Runtime } from "../src/effects/killCombo.js";
import {
	NATIVE_CARD,
	computeSkillWindowMetrics,
	getSkillWindowChrome,
	createGeneralBadgeNode,
	resolveSkillWindowPlayerName,
	scaleCardNode,
	resolveSkillAssetUrl,
	mountSkillWindowChrome,
	unmountSkillWindowChrome,
} from "../src/ui/sourceSkillWindowCore.js";
import {
	getSourceMoveLayout,
	getSourceMoveTitle,
	decorateSourceMoveDialog,
	closeSourceMoveDialog,
	createAiMovePreviewController,
	getSourceMoveAreaLabel,
} from "../src/ui/sourceMoveDialog.js";
import { decorateSourceRevealDialog } from "../src/ui/sourceReveal.js";
import {
	decorateSourcePlayerCardDialog,
	decorateSourceSwapCardDialog,
	closeSourceZoneDialog,
} from "../src/ui/sourceZoneDialog.js";
import {
	decorateSourceGeneralDialog,
	closeSourceGeneralDialog,
	isWuguDialog,
} from "../src/ui/sourceGeneralDialogs.js";
import { createSourcePindianController, PINDIAN_SPINE_ACTIONS } from "../src/ui/sourcePindianWindow.js";
import { decorateSourceSkillWindow, closeSourceSkillWindow } from "../src/ui/sourceSkillWindows.js";
import { setupDialogVisibility } from "../src/ui/dialogVisibility.js";
import { updateDialogCardSizing } from "../src/ui/dialogCardSizing.js";

function createTestBrowserEnv(width = 1650, height = 750) {
	const dom = domFixture();
	const { document, Element, environment, advance } = dom;
	document.querySelectorAll = selector => document.body.querySelectorAll(selector);
	class FakeMutationObserver {
		constructor(cb) {
			this.cb = cb;
			this.targets = [];
		}
		observe(target) {
			this.targets.push(target);
			target._observers ||= [];
			target._observers.push(this);
		}
		disconnect() {
			for (const t of this.targets) {
				t._observers = (t._observers || []).filter(o => o !== this);
			}
			this.targets = [];
		}
	}
	class FakeResizeObserver {
		constructor(cb) {
			this.cb = cb;
		}
		observe() {}
		disconnect() {}
	}
	const view = {
		innerWidth: width,
		innerHeight: height,
		MutationObserver: FakeMutationObserver,
		ResizeObserver: FakeResizeObserver,
		addEventListener: document.addEventListener,
		removeEventListener: document.removeEventListener,
	};
	document.defaultView = view;

	const arena = document.createElement("div");
	arena.id = "arena";
	arena.className = "decadeUI";
	arena.clientWidth = width;
	arena.clientHeight = height;
	document.body.appendChild(arena);

	const makeDialog = () => {
		const dialog = document.createElement("div");
		dialog.className = "dialog";
		dialog.contentContainer = document.createElement("div");
		dialog.contentContainer.className = "content-container";
		dialog.content = document.createElement("div");
		dialog.content.className = "content";
		dialog.contentContainer.appendChild(dialog.content);
		dialog.appendChild(dialog.contentContainer);
		dialog.buttons = [];
		arena.appendChild(dialog);
		return dialog;
	};

	const makeCardButton = (card, type = "card") => {
		const btn = document.createElement("div");
		btn.className = `card button hh-original-card${type === "blank" ? " blank" : ""}`;
		btn.link = card;
		if (type !== "blank") {
			const body = document.createElement("div");
			body.textContent = card?.name || "sha";
			btn.appendChild(body);
		}
		return btn;
	};

	const notifyMutations = target => {
		for (const obs of target?._observers || []) obs.cb([]);
	};

	return {
		...dom,
		view,
		arena,
		makeDialog,
		makeCardButton,
		notifyMutations,
		environment,
		advance,
	};
}

test("move boards fit desktop, landscape and portrait arenas with authentic 126x174 aspect ratio", () => {
	for (const [width, height] of [
		[1650, 750],
		[1366, 768],
		[844, 390],
		[390, 844],
		[320, 568],
	]) {
		for (const rows of [1, 2, 3]) {
			const s = getSourceMoveLayout(width, height, rows, 5);
			assert.ok(s.board <= width);
			assert.ok(s.scale >= 0.34 && s.scale <= 1.15);
			assert.equal(s.winStyle, rows === 1 ? 2 : 1);
			assert.equal(s.showEx, rows >= 3);
			assert.ok(Math.abs(s.cardWidth / s.cardHeight - NATIVE_CARD.width / NATIVE_CARD.height) < 1e-10);
			assert.ok(s.top >= 0 && s.top < height);
			assert.ok(s.panelHeight >= s.contentTop + s.bodyHeight + 16);
		}
	}
});

test("titles use the real skill name and preserve plain labels for non-skill sorting", () => {
	const lib = { skill: { guanxing: {}, xunxun: {} } };
	const get = { translation: id => ({ guanxing: "观星", xunxun: "恂恂" })[id] || id };
	assert.equal(getSourceMoveTitle({ name: "chooseToMove", parent: { name: "guanxing" } }, get, lib), "观星");
	assert.equal(getSourceMoveTitle({ name: "chooseToMove", prompt: "自若：请整理手牌顺序" }, get, lib), "自若");
	assert.equal(
		getSourceMoveTitle(
			{ name: "chooseToMove", prompt: "点击或拖动将牌移动到牌堆顶或牌堆底", list: [["牌堆顶", []], ["牌堆底"]] },
			get,
			lib
		),
		"观星"
	);
	const event = { name: "chooseToMove", skill: "xunxun" };
	event.parent = event;
	assert.equal(getSourceMoveTitle(event, get, lib), "恂恂");
});

test("wide skill boards fit narrow screens even below the preferred minimum card scale", () => {
	for (const [width, height] of [[320, 568], [390, 844], [844, 390]]) {
		const metrics = computeSkillWindowMetrics(width, height, { designContentWidth: 1500 });
		assert.ok(1500 * metrics.unit <= width - 16);
	}
});

test("Wugu detection terminates on cyclic event ancestry", () => {
	const env = createTestBrowserEnv();
	const dialog = env.makeDialog();
	dialog.videoId = 7;
	const event = { name: "chooseButton" };
	event.parent = event;
	assert.equal(isWuguDialog(dialog, event), false);
});

test("native textbuttons retain their nodes, links and caption hosts in the options window", () => {
	const env = createTestBrowserEnv();
	const dialog = env.makeDialog();
	const buttons = ["摸两张牌", "回复一点体力", "取消"].map(label => {
		const caption = env.document.createElement("div");
		caption.className = "caption";
		const button = env.document.createElement("div");
		button.className = "popup text textbutton selectable";
		button.textContent = label;
		button.link = label;
		caption.appendChild(button);
		dialog.content.appendChild(caption);
		return button;
	});
	dialog.buttons = buttons;
	assert.equal(decorateSourceGeneralDialog(dialog, { name: "chooseButton", dialog }, { ui: { arena: env.arena } }), true);
	assert.ok(dialog.classList.contains("is-text-buttons"));
	for (const button of buttons) {
		assert.ok(button.classList.contains("hh-skill2025-option-btn"));
		assert.ok(button.parentElement.classList.contains("hh-gen-option-host"));
		assert.equal(button.link, button.textContent);
	}
	closeSourceGeneralDialog(dialog);
});

test("ordinary non-matching dialogs and mismatched event dialogs are left untouched by move decorator", () => {
	const dialog = {};
	assert.equal(decorateSourceMoveDialog(dialog, { name: "chooseButton", dialog }, {}), false);
	assert.equal(decorateSourceMoveDialog(dialog, { name: "chooseToMove", dialog: {} }, {}), false);
	assert.doesNotThrow(() => closeSourceMoveDialog(dialog));
});

test("all extracted Laya 2025 textures and derived files match SHA-256 and PNG dimensions", () => {
	const root = new URL("../assets/move-dialog/", import.meta.url);
	const config = JSON.parse(fs.readFileSync(new URL("sources.json", root), "utf8"));
	assert.ok(config.files.length >= 60);
	for (const record of [...config.files, ...config.derived]) {
		const filename = new URL(record.file, root);
		assert.ok(fs.statSync(filename).size < 10485760, `Large resource hashing prohibited: ${record.file}`);
		const bytes = fs.readFileSync(filename);
		assert.equal(createHash("sha256").update(bytes).digest("hex"), record.sha256, `SHA mismatch for ${record.file}`);
		if (record.file.endsWith(".png") && Array.isArray(record.size)) {
			assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], record.size, `Size mismatch for ${record.file}`);
		}
	}
	assert.ok(
		fs.readFileSync(new URL("panel.png", root)).equals(fs.readFileSync(new URL("../image/ui/dialog/dialog5.png", import.meta.url)))
	);
	assert.equal(config.loadingStyle.value, "onlineUI");
});

test("PinDian FX_eff_yingmeiying Spine 4 binary decodes both play (win) and play2 (not-win) animations", async () => {
	const spine = await loadSpine4Runtime();
	const folder = new URL("../assets/move-dialog/pindian-result/", import.meta.url);
	const atlasText = fs.readFileSync(new URL("FX_eff_yingmeiying.atlas.txt", folder), "utf8");
	const skelBytes = new Uint8Array(fs.readFileSync(new URL("FX_eff_yingmeiying.skel", folder)));
	const fakeImg = { width: 970, height: 970 };

	const winModel = decodeKillCombo(spine, PINDIAN_SPINE_ACTIONS.win, atlasText, skelBytes, {
		"FX_eff_yingmeiying.png": fakeImg,
	});
	const loseModel = decodeKillCombo(spine, PINDIAN_SPINE_ACTIONS.lose, atlasText, skelBytes, {
		"FX_eff_yingmeiying.png": fakeImg,
	});
	assert.ok(winModel.animation.duration > 1.0 && winModel.animation.duration < 1.3);
	assert.ok(loseModel.animation.duration > 2.0 && loseModel.animation.duration < 2.4);
});

test("human Guanxing dialog mounts 2025 chrome, 5+5 slots, yxt pills, and authentic hide/show window toggle", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();
	const topLabel = env.document.createElement("div");
	topLabel.className = "text center choosetomove";
	topLabel.textContent = "牌堆顶";
	const topCards = env.document.createElement("div");
	topCards.className = "buttons popup guanxing";
	for (let i = 0; i < 5; i++) topCards.appendChild(env.makeCardButton({ name: "sha", number: i + 1 }));

	const botLabel = env.document.createElement("div");
	botLabel.className = "text center choosetomove";
	botLabel.textContent = "牌堆底";
	const botCards = env.document.createElement("div");
	botCards.className = "buttons popup guanxing";

	dialog.content.append(topLabel, topCards, botLabel, botCards);
	dialog.buttons = [...topCards.children];

	const lib = { skill: { guanxing: {} } };
	const get = { translation: id => ({ guanxing: "观星" })[id] || id };
	const _status = { clicked: true };
	const game = {};
	const ui = { arena: env.arena, dialogs: [dialog], controls: [], updates: [], control: env.document.createElement("div"), create: { control: () => env.document.createElement("div") } };

	const ok = decorateSourceSkillWindow(dialog, { name: "chooseToMove", skill: "guanxing", dialog }, { lib, get, ui, game, _status });
	assert.equal(ok, true);
	assert.ok(dialog.classList.contains("hh-skill2025-window"));
	assert.equal(dialog.dataset.winStyle, "1");

	const chrome = getSkillWindowChrome(dialog);
	assert.equal(chrome.titleEl.textContent, "观星");
	assert.equal(dialog.querySelectorAll(".hh-skill2025-area-title").length, 2);
	assert.equal(dialog.querySelectorAll(".hh-skill2025-slot").length, 10);

	// dialogVisibility and dialogCardSizing must defer to .hh-skill2025-window
	const vis = setupDialogVisibility({ game, ui, _status }, env.document);
	assert.equal(vis.attach(dialog), undefined);
	assert.equal(vis.button, null);
	const prevScale = topCards.children[0].style.scale;
	updateDialogCardSizing(dialog, 0.5, { name: "chooseToMove", dialog });
	assert.equal(topCards.children[0].style.scale, prevScale);

	// Hide button collapses window and mounts "显示弹窗" button on arena; clicking showBtn restores it
	assert.equal(chrome.showBtn.hidden, true);
	chrome.hideBtn.emit("click");
	assert.equal(_status.clicked, false);
	assert.ok(dialog.classList.contains("hh-skill2025-collapsed"));
	assert.equal(chrome.showBtn.hidden, false);
	assert.equal(chrome.showBtn.textContent, "显示弹窗");
	assert.equal(chrome.showBtn.parentNode, env.arena);

	chrome.showBtn.emit("click");
	assert.equal(dialog.classList.contains("hh-skill2025-collapsed"), false);
	assert.equal(chrome.showBtn.hidden, true);

	closeSourceSkillWindow(dialog);
	assert.equal(dialog.classList.contains("hh-skill2025-window"), false);
});

test("Yicheng keeps 5+7 swap slots, separates changing point totals, and conceals duplicate public reveals", async () => {
	const env = createTestBrowserEnv();
	const top = Array.from({ length: 5 }, (_, i) => ({ name: "sha", number: i + 1 }));
	const hand = Array.from({ length: 7 }, (_, i) => ({ name: "shan", number: i + 2 }));
	const after = [];
	const owner = { name: "olyicheng", insertAfter(fn) { after.push(fn); } };
	const context = { ui: { arena: env.arena }, lib: { config: { animation: false }, skill: { olyicheng: {} } }, game: {}, _status: {}, get: { position: () => "c", owner: () => null, translation: () => "易城" } };
	const reveal = env.makeDialog();
	reveal.buttons = top.map(card => env.makeCardButton(card));
	reveal.content.append(...reveal.buttons);
	assert.equal(decorateSourceRevealDialog(reveal, { name: "showCards", cards: top, parent: owner }, context), true);
	const clones = reveal.buttons.slice();
	const dialog = env.makeDialog();
	const groups = [top, hand].map((cards, i) => {
		const label = env.document.createElement("div");
		label.textContent = i ? "手牌" : "牌堆顶（现15=原15）";
		const row = env.document.createElement("div");
		row.className = "buttons popup guanxing";
		row.append(...cards.map(card => env.makeCardButton(card)));
		dialog.content.append(label, row);
		return { label, row };
	});
	const event = { name: "chooseToMove", parent: owner, dialog, filterMove: (from, to) => typeof to !== "number" };
	assert.equal(decorateSourceMoveDialog(dialog, event, context), true);
	assert.equal(dialog.querySelectorAll(".hh-skill2025-slot").length, 12);
	assert.deepEqual(dialog.querySelectorAll(".hh-skill2025-area-title-text").map(node => node.textContent), ["牌堆顶", "手牌"]);
	assert.equal(dialog.querySelector(".hh-move-row-detail").textContent, "现15 = 原15");
	assert.ok(clones.every(node => node.style.visibility === "hidden"));
	assert.ok(clones.every((node, i) => top[i].clone === node && node.fixed));
	groups[0].label.textContent = "牌堆顶（现22>原15）";
	env.notifyMutations(dialog.content);
	assert.equal(dialog.querySelector(".hh-move-row-detail").textContent, "现22 > 原15");
	assert.equal(dialog.querySelector(".hh-skill2025-area-title-text").textContent, "牌堆顶");
	const chrome = getSkillWindowChrome(dialog);
	chrome.setCollapsed(true);
	assert.ok(clones.every(node => node.style.visibility === ""));
	chrome.setCollapsed(false);
	assert.ok(clones.every(node => node.style.visibility === "hidden"));
	closeSourceMoveDialog(dialog);
	assert.ok(clones.every(node => node.style.visibility === ""));
	// A spectator sees the same public top cards, while the AI hand stays private.
	context.game.me = {};
	context.ui.create = { button: card => env.makeCardButton(card) };
	const ai = { isUnderControl: () => false };
	const controller = createAiMovePreviewController(context, { ...env.environment, setInterval: () => 1, clearInterval() {} });
	const token = controller.start(ai, 1000, { ...event, player: ai, list: [["牌堆顶", top], ["手牌", hand]], result: { bool: true, moved: [top, hand] } });
	assert.ok(token);
	const preview = env.arena.querySelector(".hh-skill2025-ai-move");
	assert.equal(preview.querySelectorAll(".hh-skill2025-slot").length, 12);
	assert.equal(preview.querySelectorAll(".is-facedown").length, 7);
	assert.equal(preview.querySelectorAll(".button.hh-skill2025-ai-card").length, 5);
	assert.ok(clones.every(node => node.style.visibility === "hidden"));
	controller.stop(token);
	assert.ok(clones.every(node => node.style.visibility === ""));
	await after[0]();
	assert.ok(clones.every(node => !node.parentNode));
});

test("card-and-target windows retain native selection limits, suppress duplicate reveals, and restore native visibility flags", async () => {
	const env = createTestBrowserEnv();
	const cards = [{ name: "sha" }, { name: "shan" }];
	const after = [];
	const owner = { name: "olchenglie", insertAfter(fn) { after.push(fn); } };
	const context = { ui: { arena: env.arena }, lib: { config: { animation: false }, skill: { olchenglie: {} } }, game: {}, _status: {}, get: { position: () => "c", owner: () => null, translation: id => id === "olchenglie" ? "骋烈" : id } };
	const reveal = env.makeDialog();
	reveal.buttons = cards.map(card => env.makeCardButton(card));
	reveal.content.append(...reveal.buttons);
	assert.equal(decorateSourceRevealDialog(reveal, { name: "showCards", cards, parent: owner }, context), true);
	const clones = reveal.buttons.slice();
	for (const hasNativeFlag of [true, false]) {
		const dialog = env.makeDialog();
		const wrap = env.document.createElement("div");
		wrap.className = "buttons";
		dialog.buttons = cards.map(card => env.makeCardButton(card));
		wrap.append(...dialog.buttons);
		dialog.content.appendChild(wrap);
		const filterTarget = () => true;
		const event = { name: "chooseButtonTarget", dialog, filterTarget, selectButton: 1, selectTarget: 1, forced: true };
		if (hasNativeFlag) event.canHidden = true;
		assert.equal(decorateSourceGeneralDialog(dialog, event, context), true);
		assert.ok(dialog.classList.contains("hh-skill2025-target-dialog"));
		assert.equal(event.canHidden, false);
		assert.equal(event.selectButton, 1);
		assert.equal(event.selectTarget, 1);
		assert.equal(event.filterTarget, filterTarget);
		assert.equal(event.forced, true);
		assert.ok(parseFloat(dialog.style["--hh-sw-choice-width"]) < env.arena.clientWidth);
		assert.ok(clones.every(node => node.classList.contains("hh-source-reveal-suspended")));
		getSkillWindowChrome(dialog).setCollapsed(true);
		assert.ok(clones.every(node => node.style.visibility === "hidden"));
		closeSourceGeneralDialog(dialog);
		assert.equal(event.canHidden, hasNativeFlag ? true : undefined);
		assert.equal(Object.hasOwn(event, "canHidden"), hasNativeFlag);
		assert.ok(clones.every(node => node.style.visibility === "" && !node.classList.contains("hh-source-reveal-suspended")));
	}
	await after[0]();
});

test("move area labels preserve all native comparison signs outside the vertical pill", () => {
	assert.deepEqual(getSourceMoveAreaLabel("〖骋烈〗展示"), { label: "展示", detail: "" });
	assert.deepEqual(getSourceMoveAreaLabel("你的手牌"), { label: "手牌", detail: "" });
	for (const sign of ["<", "=", ">"] ) {
		assert.deepEqual(getSourceMoveAreaLabel(`牌堆顶（现22${sign}原30）`), { label: "牌堆顶", detail: `现22 ${sign} 原30` });
	}
	assert.deepEqual(getSourceMoveAreaLabel("手牌"), { label: "手牌", detail: "" });
});

test("AI spectator Guanxing preview renders face-down cards, '{武将名}正在排列卡牌', countdown bar, and animates into final moved rows", () => {
	const env = createTestBrowserEnv(1650, 750);
	const intervals = new Map();
	let seq = 0;
	const lib = { skill: { guanxing: {} } };
	const get = {
		translation: id => ({ guanxing: "观星", zhugeliang: "界诸葛亮" })[id] || String(id),
		slimName: p => p?.label || "界诸葛亮",
		is: { shownCard: () => false },
	};
	const game = { me: { name: "xuncai" } };
	const ui = { arena: env.arena };
	const _status = {};

	const ctrl = createAiMovePreviewController(
		{ lib, game, ui, get, _status },
		{
			now: env.environment.now,
			setTimer: env.environment.setTimer,
			clearTimer: env.environment.clearTimer,
			setInterval(fn, ms) {
				const id = ++seq;
				const loop = () => {
					if (!intervals.has(id)) return;
					fn();
					intervals.set(id, env.environment.setTimer(loop, ms));
				};
				intervals.set(id, env.environment.setTimer(loop, ms));
				return id;
			},
			clearInterval(id) {
				const t = intervals.get(id);
				if (t) env.environment.clearTimer(t);
				intervals.delete(id);
			},
		}
	);

	const cards = Array.from({ length: 5 }, (_, i) => ({ name: "sha", number: i + 1 }));
	const aiPlayer = { name: "zhugeliang", label: "界诸葛亮", isUnderControl: () => false };
	const event = {
		name: "chooseToMove",
		skill: "guanxing",
		player: aiPlayer,
		list: [["牌堆顶", cards.slice()], ["牌堆底", []]],
		result: {
			bool: true,
			moved: [[cards[2]], [cards[0], cards[1], cards[3], cards[4]]],
		},
	};

	const token = ctrl.start(aiPlayer, 1800, event);
	assert.ok(token);
	const previewDialog = env.arena.querySelector(".hh-skill2025-ai-move");
	assert.ok(previewDialog);

	const chrome = getSkillWindowChrome(previewDialog);
	assert.equal(chrome.titleEl.textContent, "观星");
	assert.equal(chrome.descEl.textContent, "界诸葛亮正在排列卡牌");
	assert.equal(chrome.timerEl.hidden, false);

	const aiCards = previewDialog.querySelectorAll(".hh-skill2025-ai-card");
	assert.equal(aiCards.length, 5);
	assert.ok(aiCards.every(c => c.classList.contains("is-facedown")));

	const initialTopTransforms = aiCards.map(c => c.style.transform);
	env.advance(1600);
	const settledTransforms = aiCards.map(c => c.style.transform);
	// Cards [0,1,3,4] moved to bottom row (different Y), card [2] moved to top slot 0
	assert.notDeepEqual(settledTransforms, initialTopTransforms);

	ctrl.stop(token);
	assert.equal(env.arena.querySelector(".hh-skill2025-ai-move"), null);
});

test("SelectCardWindow (choosePlayerCard/discardPlayerCard/gainPlayerCard) renders Hand + 5 named Equip slots + 3 named Judge slots", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();

	const hTitle = env.document.createElement("div");
	hTitle.textContent = "手牌区";
	const hBtns = env.document.createElement("div");
	hBtns.className = "buttons";
	const h1 = env.makeCardButton({ name: "sha" }, "blank");
	const h2 = env.makeCardButton({ name: "shan" }, "blank");
	hBtns.append(h1, h2);

	const eTitle = env.document.createElement("div");
	eTitle.textContent = "装备区";
	const eBtns = env.document.createElement("div");
	eBtns.className = "buttons";
	const horse = env.makeCardButton({ name: "chitu", subtype: "equip4" });
	horse.classList.add("selectable");
	eBtns.appendChild(horse);

	const jTitle = env.document.createElement("div");
	jTitle.textContent = "判定区";
	const jBtns = env.document.createElement("div");
	jBtns.className = "buttons";
	const lebu = env.makeCardButton({ name: "lebu" });
	lebu.classList.add("selectable");
	jBtns.appendChild(lebu);

	dialog.content.append(hTitle, hBtns, eTitle, eBtns, jTitle, jBtns);
	dialog.buttons = [h1, h2, horse, lebu];

	const get = {
		translation: id => ({ guohe: "过河拆桥", caocao: "曹操" })[id] || String(id),
		slimName: p => p?.label || "曹操",
		subtype: c => c?.subtype || "",
		select: s => [s, s],
	};
	const lib = { card: { guohe: {} } };
	const event = {
		name: "discardPlayerCard",
		card: { name: "guohe" },
		target: { label: "曹操" },
		selectButton: 1,
		dialog,
	};

	assert.equal(decorateSourcePlayerCardDialog(dialog, event, { ui: { arena: env.arena }, get, lib, game: {}, _status: {} }), true);
	assert.equal(dialog.dataset.winStyle, "1");
	assert.equal(dialog.querySelectorAll(".hh-skill2025-area-title").length, 3);
	const slotLabels = dialog.querySelectorAll(".hh-skill2025-slot-label").map(n => n.textContent);
	assert.deepEqual(slotLabels, ["武器", "防具", "防御马", "进攻马", "宝物", "闪电", "乐不思蜀", "兵粮寸断"]);
	assert.ok(h1.classList.contains("hh-skill2025-facedown-btn"));
	// Attack horse (index 3) sits further right than slot 0; Lebu (index 1) sits at judge slot 1
	assert.ok(parseInt(horse.style.left, 10) > 300);
	assert.ok(parseInt(lebu.style.left, 10) > 100);

	closeSourceZoneDialog(dialog);
});

test("SwapCardWindow (moveCard) builds two-seat 8-slot board and animates selected card to destination row", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();
	const btnsWrap = env.document.createElement("div");
	btnsWrap.className = "buttons";
	const weaponCard = { name: "qinggang", subtype: "equip1" };
	const btn = env.makeCardButton(weaponCard);
	btn.classList.add("selectable");
	btnsWrap.appendChild(btn);
	dialog.content.appendChild(btnsWrap);
	dialog.buttons = [btn];

	const src = { label: "张郃", getCards: () => [weaponCard] };
	const dst = { label: "刘备", getCards: () => [] };
	const parent = { name: "moveCard", skill: "qiaobian", result: { targets: [src, dst] } };
	const event = {
		name: "chooseButton",
		targets0: src,
		targets1: dst,
		nojudge: false,
		dialog,
		getParent: () => parent,
	};
	const lib = { skill: { qiaobian: {} } };
	const get = {
		translation: id => ({ qiaobian: "巧变" })[id] || String(id),
		slimName: p => p?.label || "",
		subtype: c => c?.subtype || "",
		position: () => "e",
	};
	const ui = { arena: env.arena, create: { button: c => env.makeCardButton(c) } };

	assert.equal(decorateSourceSwapCardDialog(dialog, event, { ui, get, lib, game: {}, _status: {} }), true);
	assert.equal(dialog.querySelectorAll(".hh-skill2025-slot").length, 16);
	const topY = btn.style.top;
	btn.classList.add("selected");
	env.notifyMutations(dialog.content);
	assert.notEqual(btn.style.top, topY);
	assert.ok(parseInt(btn.style.top, 10) > parseInt(topY, 10));

	closeSourceZoneDialog(dialog);
});

test("general badges use string character names, visible portrait crops and an independent country strip above their frame", () => {
	const env = createTestBrowserEnv();
	const player = { name: "caocao", name1: "caocao", group: "wei", node: { avatar: { style: { backgroundImage: 'url("custom-caocao.webp")' } } } };
	const get = { slimNameHorizontal(id) { assert.equal(typeof id, "string"); return id === "caocao" ? "<span>界</span>曹操" : ""; } };
	const badge = createGeneralBadgeNode(env.document, player, { get });
	assert.deepEqual(badge.children.map(node => node.className), ["hh-skill2025-gen-frame", "hh-skill2025-gen-head", "hh-skill2025-gen-namebg", "hh-skill2025-gen-namebar"]);
	assert.equal(badge.querySelector(".hh-skill2025-gen-head").style.backgroundImage, 'url("custom-caocao.webp")');
	assert.equal(badge.querySelector(".hh-skill2025-gen-head").style.backgroundPosition, "center 20%");
	assert.equal(badge.querySelector(".hh-skill2025-gen-namebar").textContent, "界曹操");
	assert.equal(badge.querySelector(".hh-skill2025-gen-namebg").style.backgroundColor, "#1A466FCC");
});

test("badge portraits use the shown vice general and native background resolver without revealing a hidden identity", () => {
	const env = createTestBrowserEnv();
	const lib = { translate: { liubei: "刘备", unknown: "未知", custom_alias: "别名武将" } };
	const player = { name: "liubei", name1: "caocao", name2: "liubei", group: "shu", node: { avatar: { style: { backgroundImage: 'url("secret-caocao.jpg")' } }, avatar2: { style: { backgroundImage: 'url("shown-liubei.jpg")' } } } };
	const shown = createGeneralBadgeNode(env.document, player, { lib });
	assert.equal(shown.querySelector(".hh-skill2025-gen-head").style.backgroundImage, 'url("shown-liubei.jpg")');
	assert.equal(shown.querySelector(".hh-skill2025-gen-namebar").textContent, "刘备");
	const hidden = createGeneralBadgeNode(env.document, { ...player, name: "unknown" }, { lib });
	assert.equal(hidden.querySelector(".hh-skill2025-gen-head").portraitId, "unknown");
	assert.equal(hidden.querySelector(".hh-skill2025-gen-head").style.backgroundImage, undefined);
	assert.equal(hidden.querySelector(".hh-skill2025-gen-namebar").textContent, "未知");
	const alias = createGeneralBadgeNode(env.document, { name: "custom_alias" }, { lib });
	assert.equal(alias.querySelector(".hh-skill2025-gen-head").portraitId, "custom_alias");
	assert.equal(resolveSkillWindowPlayerName({ name: "liubei" }, { lib }), "刘备");
});

test("WuGuFengDengWindow uses 4-column grid, keeps claimed cards in place, and attaches general avatar badge", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();
	dialog.videoId = 42;
	const caption = env.document.createElement("div");
	caption.className = "caption";
	caption.textContent = "五谷丰登";
	const btnsWrap = env.document.createElement("div");
	btnsWrap.className = "buttons";
	const btns = Array.from({ length: 5 }, (_, i) => env.makeCardButton({ name: "tao", number: i + 1 }));
	btnsWrap.append(...btns);
	dialog.content.append(caption, btnsWrap);
	dialog.buttons = btns.slice();

	const chooser = { name: "liubei", group: "shu", label: "刘备", getName: () => "刘备" };
	const game = { players: [chooser], me: { name: "guanyu" } };
	const lib = { assetURL: "" };
	const get = { slimName: p => p?.label || "", translation: p => p?.label || String(p) };
	const _status = { event: { name: "wugu", target: chooser } };

	assert.equal(decorateSourceGeneralDialog(dialog, _status.event, { ui: { arena: env.arena }, get, lib, game, _status }), true);
	assert.equal(dialog.dataset.winStyle, "1"); // 5 cards -> 2 rows -> bg-big
	assert.equal(getSkillWindowChrome(dialog).descEl.textContent, "等待刘备选择卡牌");

	// Simulate first card claimed by 刘备
	const setion = env.document.createElement("div");
	setion.className = "cardsetion";
	setion.textContent = "刘备";
	btns[0].appendChild(setion);
	dialog.buttons.splice(0, 1);
	env.notifyMutations(dialog.content);

	assert.ok(btns[0].classList.contains("hh-skill2025-claimed"));
	const badge = btns[0].querySelector(".hh-skill2025-gen-badge");
	assert.ok(badge);
	assert.equal(badge.querySelector(".hh-skill2025-gen-namebar").textContent, "刘备");
	// A later skin/name update must replace the badge once, without observer churn.
	chooser._tempTranslate = "昭烈帝";
	chooser.node = { avatar: { style: { backgroundImage: 'url("skin/liubei.jpg")' } } };
	env.notifyMutations(dialog.content);
	const refreshed = btns[0].querySelector(".hh-skill2025-gen-badge");
	assert.notEqual(refreshed, badge);
	assert.equal(refreshed.querySelector(".hh-skill2025-gen-namebar").textContent, "昭烈帝");
	assert.equal(refreshed.querySelector(".hh-skill2025-gen-head").style.backgroundImage, 'url("skin/liubei.jpg")');
	env.notifyMutations(dialog.content);
	assert.equal(btns[0].querySelector(".hh-skill2025-gen-badge"), refreshed);

	// Native rich labels include the seat when two players share a general name.
	chooser.getName = rich => rich ? "<span>刘备[一]</span>" : "刘备";
	const duplicate = { name: "liubei", group: "wei", label: "刘备", getName: rich => rich ? "<span>刘备[二]</span>" : "刘备" };
	game.players.push(duplicate);
	setion.textContent = "刘备[二]";
	env.notifyMutations(dialog.content);
	assert.equal(btns[0].querySelector(".hh-skill2025-gen-namebg").style.backgroundColor, "#1A466FCC");
	assert.equal(btns[0].querySelectorAll(".hh-skill2025-gen-badge").length, 1);

	closeSourceGeneralDialog(dialog);
});

test("PinDianWindow opens dual and multi layouts with point headers and soft divider, and closes on ui.clear", () => {
	const env = createTestBrowserEnv(1650, 750);
	let cleared = 0;
	const ui = {
		arena: env.arena,
		clear() {
			cleared++;
		},
	};
	const lib = { config: { animation: false }, skill: { quhu: {} }, assetURL: "" };
	const get = {
		translation: id => ({ quhu: "驱虎" })[id] || String(id),
		slimName: p => p?.label || "",
		number: c => c?.number || 0,
	};
	const p1 = { label: "荀彧", group: "wei" };
	const p2 = { label: "吕布", group: "qun" };
	const p3 = { label: "貂蝉", group: "qun" };
	const c1 = { name: "sha", number: 13, copy: () => env.makeCardButton({ name: "sha", number: 13 }) };
	const c2 = { name: "shan", number: 6, copy: () => env.makeCardButton({ name: "shan", number: 6 }) };
	const c3 = { name: "tao", number: 9, copy: () => env.makeCardButton({ name: "tao", number: 9 }) };
	const _status = { event: { name: "chooseToCompare", skill: "quhu", num1: 13, num2: 6 } };

	const ctrl = createSourcePindianController(
		{ lib, game: {}, ui, get, _status },
		{
			document: env.document,
			now: env.environment.now,
			setTimer: env.environment.setTimer,
			clearTimer: env.environment.clearTimer,
			requestFrame: () => 1,
			cancelFrame: () => {},
		}
	);

	assert.equal(ctrl.openCompare(p1, c1, [p2], [c2], _status.event), true);
	assert.ok(ctrl.activeDialog.classList.contains("is-dual"));
	assert.equal(getSkillWindowChrome(ctrl.activeDialog).titleEl.textContent, "驱虎");
	const points = ctrl.activeDialog.querySelectorAll(".hh-skill2025-pindian-point").map(n => n.textContent);
	assert.deepEqual(points, ["点数：K", "点数：6"]);

	env.advance(1000);
	assert.equal(ctrl.activeDialog.querySelector(".hh-skill2025-pindian-stamp").hidden, true);
	_status.event.result = { bool: true };
	env.advance(50);
	assert.equal(ctrl.activeDialog.querySelector(".hh-skill2025-pindian-stamp").dataset.outcome, "win");
	// Skill modifiers can reverse the printed card comparison before compareFixing finishes.
	const corrected = { name: "chooseToCompareEffect", num1: 3, num2: 6 };
	ctrl.openCompare(p1, c1, [p2], [c2], corrected);
	env.advance(1600);
	assert.equal(ctrl.activeDialog.querySelector(".hh-skill2025-pindian-stamp").hidden, true);
	corrected.result = { bool: false };
	env.advance(50);
	assert.equal(ctrl.activeDialog.querySelector(".hh-skill2025-pindian-stamp").dataset.outcome, "lose");
	assert.equal(ctrl.activeDialog.querySelector(".hh-skill2025-pindian-point").textContent, "点数：3");

	// Multi-target PinDian has soft-divider
	assert.equal(ctrl.openCompare(p1, c1, [p2, p3], [c2, c3], { name: "chooseToCompareMultiple", skill: "quhu" }), true);
	assert.ok(ctrl.activeDialog.classList.contains("is-multi"));
	assert.ok(ctrl.activeDialog.querySelector(".hh-skill2025-pindian-divider"));
	// Sequential rounds reuse one window and use each target's resolved result.
	const multiple = { name: "chooseToCompareMultiple", targets: [p2, p3], cardlist: [c2, c3], result: { num1: [13], num2: [6] } };
	ctrl.openCompare(p1, c1, [p2], [c2], multiple);
	const multiDialog = ctrl.activeDialog;
	env.advance(1000);
	assert.equal(multiDialog.querySelector(".hh-skill2025-pindian-stamp").dataset.outcome, "win");
	ctrl.openCompare(p1, c1, [p3], [c3], multiple);
	assert.equal(ctrl.activeDialog, multiDialog);
	env.advance(1000);
	assert.equal(multiDialog.querySelector(".hh-skill2025-pindian-stamp").hidden, true);
	multiple.result.num1[1] = 3;
	multiple.result.num2[1] = 9;
	env.advance(50);
	assert.equal(multiDialog.querySelector(".hh-skill2025-pindian-stamp").dataset.outcome, "lose");

	ui.clear();
	assert.equal(cleared, 1);
	assert.equal(ctrl.active, false);
});

test("character selection dialogs and plain prompt bars are excluded from 2025 SkillWindow decoration", () => {
	const env = createTestBrowserEnv(1650, 750);

	// 1. Character button dialog
	const charDialog = env.makeDialog();
	const wrap = env.document.createElement("div");
	wrap.className = "buttons";
	const charBtn = env.document.createElement("div");
	charBtn.className = "button character";
	wrap.appendChild(charBtn);
	charDialog.content.appendChild(wrap);
	charDialog.buttons = [charBtn];
	assert.equal(decorateSourceSkillWindow(charDialog, { name: "chooseButton", dialog: charDialog }, { ui: { arena: env.arena }, lib: {}, get: {}, game: {}, _status: {} }), false);

	// 2. Plain prompt dialog
	const promptDialog = env.makeDialog();
	promptDialog.classList.add("prompt");
	const cap = env.document.createElement("div");
	cap.className = "caption";
	cap.textContent = "出牌阶段，请选择一张牌";
	promptDialog.content.appendChild(cap);
	assert.equal(decorateSourceSkillWindow(promptDialog, { name: "chooseToUse", dialog: promptDialog }, { ui: { arena: env.arena }, lib: {}, get: {}, game: {}, _status: {} }), false);
});

test("scaleCardNode scales face-down blank card buttons by native 126px width rather than 108px legacy width", () => {
	const env = createTestBrowserEnv(1650, 750);
	const facedownBtn = env.document.createElement("div");
	facedownBtn.className = "button card hh-skill2025-facedown-btn";
	const scale = scaleCardNode(facedownBtn, 0.89);
	assert.equal(scale, 0.89);
	assert.equal(facedownBtn.style.scale, "0.89");
});

test("USs virtual card bar dialog resolves asset URLs, splits basic and trick rows with 24px gap, and preserves bar backgrounds", () => {
	const env = createTestBrowserEnv(1650, 750);
	env.document.baseURI = "http://127.0.0.1:8080/app/index.html";
	const dialog = env.makeDialog();
	const wrap = env.document.createElement("div");
	wrap.className = "buttons";
	const links = [
		["", "", "sha"],
		["", "", "shan"],
		["", "", "tao"],
		["", "", "jiu"],
		["", "", "guohe"],
		["", "", "shunshou"],
		["", "", "chiling"],
	];
	const btns = links.map(link => {
		const btn = env.makeCardButton({ name: link[2] });
		btn.link = link;
		btn.classList.add("selectable");
		wrap.appendChild(btn);
		return btn;
	});
	dialog.content.appendChild(wrap);
	dialog.buttons = btns;
	const get = { type: name => (["sha", "shan", "tao", "jiu"].includes(name) ? "basic" : "trick"), translation: id => id };
	const lib = { assetURL: "" };
	assert.equal(decorateSourceGeneralDialog(dialog, { name: "chooseButton", dialog }, { ui: { arena: env.arena }, get, lib, game: {}, _status: {} }), true);
	assert.ok(dialog.classList.contains("is-vcard-bars"));
	assert.equal(dialog.dataset.winStyle, "1");
	assert.equal(btns[0].style.backgroundImage, 'url("http://127.0.0.1:8080/app/extension/HH%E4%BC%98%E5%8C%96/assets/move-dialog/vcard-bars/sha.png")');
	assert.equal(btns[6].style.backgroundImage, 'url("http://127.0.0.1:8080/app/extension/HH%E4%BC%98%E5%8C%96/assets/move-dialog/vcard-bars/chiling.png")');
	assert.equal(resolveSkillAssetUrl("assets/move-dialog/vcard-bars/sha.png", { lib, doc: env.document }), "http://127.0.0.1:8080/app/extension/HH%E4%BC%98%E5%8C%96/assets/move-dialog/vcard-bars/sha.png");
	const unit = Number(dialog.style["--hh-sw-unit"]);
	const baseTop = parseInt(btns[0].style.top, 10);
	const trickTop = parseInt(btns[4].style.top, 10);
	assert.ok(trickTop - baseTop >= Math.round((65 + 24) * unit) - 2);
	closeSourceGeneralDialog(dialog);
});

test("SwapCardWindow maps delay judge cards with non-empty position to judge slots, marks abolished zones, and supports drag-to-swap", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();
	const btnsWrap = env.document.createElement("div");
	btnsWrap.className = "buttons";
	const lebuCard = { name: "lebu" };
	const lebuBtn = env.makeCardButton(lebuCard);
	lebuBtn.classList.add("selectable");
	let clicks = 0;
	lebuBtn.click = () => {
		clicks++;
		lebuBtn.classList.toggle("selected");
	};
	btnsWrap.appendChild(lebuBtn);
	dialog.content.appendChild(btnsWrap);
	dialog.buttons = [lebuBtn];

	const src = { label: "张郃", getCards: () => [lebuCard], isDisabled: slot => slot === "equip2" };
	const dst = { label: "刘备", getCards: () => [] };
	const parent = { name: "moveCard", skill: "qiaobian", result: { targets: [src, dst] } };
	const event = { name: "chooseButton", targets0: src, targets1: dst, nojudge: false, dialog, getParent: () => parent };
	const lib = { skill: { qiaobian: {} } };
	const get = {
		translation: id => ({ qiaobian: "巧变" })[id] || String(id),
		slimName: p => p?.label || "",
		subtype: () => "",
		type: () => "delay",
		position: () => "o",
	};
	const ui = { arena: env.arena, create: { button: c => env.makeCardButton(c) } };

	assert.equal(decorateSourceSwapCardDialog(dialog, event, { ui, get, lib, game: {}, _status: {} }), true);
	const slots = dialog.querySelectorAll(".hh-skill2025-slot");
	// Slot 1 is abolished on sourceSeat ("已废除"), Slot 6 is "乐不思蜀"
	assert.ok(slots[1].classList.contains("is-abolished"));
	assert.equal(slots[1].querySelector(".hh-skill2025-slot-label").textContent, "已废除");
	assert.equal(parseInt(lebuBtn.style.left, 10), parseInt(slots[6].style.left, 10));

	// Vertical drag from top row down past midpoint toggles selection
	const topY = parseInt(lebuBtn.style.top, 10);
	lebuBtn.emit("mousedown", { button: 0, clientX: 500, clientY: topY });
	env.document.emit("mousemove", { clientX: 500, clientY: topY + 200 });
	env.document.emit("mouseup", { clientX: 500, clientY: topY + 200 });
	assert.equal(clicks, 1);
	assert.ok(lebuBtn.classList.contains("selected"));
	closeSourceZoneDialog(dialog);
});

test("SelectCardWindow enables bg-ex for 3 zones and spreads overlapping >8 hand cards on hover", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();
	const hTitle = env.document.createElement("div");
	hTitle.textContent = "手牌区";
	const hBtns = env.document.createElement("div");
	hBtns.className = "buttons";
	const handBtns = Array.from({ length: 10 }, (_, i) => env.makeCardButton({ name: "sha", number: i + 1 }, "blank"));
	hBtns.append(...handBtns);

	const eTitle = env.document.createElement("div");
	eTitle.textContent = "装备区";
	const eBtns = env.document.createElement("div");
	eBtns.className = "buttons";
	const equipBtn = env.makeCardButton({ name: "qinggang", subtype: "equip1" });
	eBtns.appendChild(equipBtn);

	const jTitle = env.document.createElement("div");
	jTitle.textContent = "判定区";
	const jBtns = env.document.createElement("div");
	jBtns.className = "buttons";
	const judgeBtn = env.makeCardButton({ name: "lebu" });
	jBtns.appendChild(judgeBtn);

	dialog.content.append(hTitle, hBtns, eTitle, eBtns, jTitle, jBtns);
	dialog.buttons = [...handBtns, equipBtn, judgeBtn];

	const get = { translation: id => id, slimName: () => "曹操", subtype: c => c?.subtype || "", select: s => [s, s] };
	const event = { name: "discardPlayerCard", target: { label: "曹操" }, selectButton: 1, dialog };
	assert.equal(decorateSourcePlayerCardDialog(dialog, event, { ui: { arena: env.arena }, get, lib: {}, game: {}, _status: {} }), true);
	assert.ok(dialog.classList.contains("hh-skill2025-has-ex"));

	const beforeLeft2 = parseInt(handBtns[2].style.left, 10);
	handBtns[1].emit("mouseenter");
	assert.ok(parseInt(handBtns[2].style.left, 10) > beforeLeft2);
	hBtns.emit("mouseleave");
	assert.equal(parseInt(handBtns[2].style.left, 10), beforeLeft2);
	closeSourceZoneDialog(dialog);
});

test("multi-row card dialogs keep fixed bg-big height inside [68u, 440u] and PinDian uses 3D flipper reveal", () => {
	const env = createTestBrowserEnv(1650, 750);
	const dialog = env.makeDialog();
	const wrap = env.document.createElement("div");
	wrap.className = "buttons";
	const btns = Array.from({ length: 35 }, (_, i) => env.makeCardButton({ name: "sha", number: (i % 13) + 1 }));
	wrap.append(...btns);
	dialog.content.appendChild(wrap);
	dialog.buttons = btns;
	assert.equal(decorateSourceGeneralDialog(dialog, { name: "chooseButton", dialog }, { ui: { arena: env.arena }, get: {}, lib: {}, game: {}, _status: {} }), true);
	const unit = Number(dialog.style["--hh-sw-unit"]);
	assert.equal(dialog.dataset.winStyle, "1");
	assert.equal(parseInt(dialog.style["--hh-sw-bg-height"], 10), Math.round(495 * unit));
	assert.ok(dialog.classList.contains("is-scrollable-cards"));
	assert.equal(parseInt(dialog.contentContainer.style.top, 10), Math.round(68 * unit));
	assert.equal(parseInt(dialog.contentContainer.style.height, 10), Math.round(372 * unit));
	closeSourceGeneralDialog(dialog);

	// Active chrome toggles #arena.hh-skill2025-active & hh-skill2025-has-desc cleanly
	const d2 = env.makeDialog();
	const c2 = mountSkillWindowChrome(d2, { ui: { arena: env.arena }, title: "观星", desc: "说明", needHideWindow: true });
	assert.ok(env.arena.classList.contains("hh-skill2025-active"));
	assert.ok(env.arena.classList.contains("hh-skill2025-has-desc"));
	c2.setCollapsed(true);
	assert.equal(env.arena.classList.contains("hh-skill2025-active"), false);
	c2.setCollapsed(false);
	assert.equal(env.arena.classList.contains("hh-skill2025-active"), true);
	unmountSkillWindowChrome(d2);
	assert.equal(env.arena.classList.contains("hh-skill2025-active"), false);

	// PinDian 3D flipper transitions from facedown to revealed
	const _status = { event: { name: "chooseToCompare", skill: "quhu", num1: 10, num2: 6 } };
	const ctrl = createSourcePindianController(
		{ lib: { config: { animation: false }, skill: { quhu: {} }, assetURL: "" }, game: {}, ui: { arena: env.arena }, get: { translation: () => "驱虎", number: c => c.number }, _status },
		{ document: env.document, now: env.environment.now, setTimer: env.environment.setTimer, clearTimer: env.environment.clearTimer, requestFrame: () => 1, cancelFrame: () => {} }
	);
	ctrl.openCompare({ label: "荀彧" }, { name: "sha", number: 10 }, [{ label: "吕布" }], [{ name: "shan", number: 6 }], _status.event);
	const flippers = ctrl.activeDialog.querySelectorAll(".hh-skill2025-pindian-flipper");
	assert.equal(flippers.length, 2);
	assert.ok(flippers.every(f => f.classList.contains("is-facedown")));
	env.advance(350);
	assert.ok(flippers.every(f => f.classList.contains("is-revealed") && !f.classList.contains("is-facedown")));
	ctrl.closeActive();
});

test("mirrored skill window background halves overlap across center seam without subpixel gap", () => {
	const cssPath = new URL("../src/styles/source-move-dialog.css", import.meta.url);
	const css = fs.readFileSync(cssPath, "utf8");
	assert.match(css, /\.hh-skill2025-bg-half\s*\{[^}]*width:\s*var\(--hh-sw-bg-half-width,\s*calc\(50%\s*\+\s*2px\)\)/);
	assert.match(css, /\.hh-skill2025-bg-half\.is-left\s*\{[^}]*right:\s*calc\(50%\s*-\s*1px\)/);
	assert.match(css, /\.hh-skill2025-bg-half\.is-right\s*\{[^}]*left:\s*calc\(50%\s*-\s*1px\)/);

	for (const width of [371, 806, 853, 1603, 2560]) {
		const metrics = computeSkillWindowMetrics(width, 750, { winStyle: 1 });
		assert.ok(
			metrics.bgHalfWidth >= Math.ceil(width * 0.5) + 2,
			`expected bgHalfWidth >= ceil(${width}*0.5)+2, got ${metrics.bgHalfWidth}`
		);
	}
});
