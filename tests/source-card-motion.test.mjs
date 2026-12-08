import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { spine } from "../src/libs/spine4-core.js";
import { decodeKillCombo } from "../src/effects/killCombo.js";
import {
	nativeStackMotion,
	nativeJudgeMotion,
	judgeEntryPlan,
	judgeArrivalPose,
	judgeMotionFrames,
	judgePhasePopFrames,
	resolveOriginalJudgeIcon,
	resolveVCardBarFile,
	sineOut,
} from "../src/ui/sourceJudgeMotion.js";
import { setupJudgeMotion } from "../src/features/judgeMotion.js";
import { setupDrawMotion } from "../src/features/drawMotion.js";
import { CARD_ANIMATION } from "../src/constants.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

test("card-motion assets manifest, PNG hashes, and Spine 4.0 tracks are valid without hashing large files", () => {
	const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "assets/card-motion/assets.json"), "utf8"));
	assert.equal(manifest.apk.sha256, undefined);
	assert.equal(manifest.client.sha256, undefined);
	assert.ok(manifest.apk.bytes > 10 * 1024 * 1024);
	assert.ok(manifest.client.bytes > 10 * 1024 * 1024);
	assert.equal(manifest.files.length, 26);

	for (const entry of manifest.files) {
		const filePath = path.join(ROOT, "assets/card-motion", entry.file);
		assert.ok(fs.existsSync(filePath), `missing asset ${entry.file}`);
		const bytes = fs.readFileSync(filePath);
		assert.equal(bytes.length, entry.bytes, `size mismatch for ${entry.file}`);
		const sha = createHash("sha256").update(bytes).digest("hex");
		assert.equal(sha, entry.sha256, `sha256 mismatch for ${entry.file}`);
	}

	const spineSpecs = [
		["panding/panding", "panding.png", "play"],
		["panding/panding", "panding.png", "play2"],
		["decide-icons/FX_BLCD_icon", "FX_BLCD_icon.png", "play"],
		["decide-icons/FX_LBSS_icon", "FX_LBSS_icon.png", "play"],
		["equip-saoguang/FX_PaiJu_ZhuangBei_saoguang", "FX_PaiJu_ZhuangBei_saoguang.png", "play"],
		["equip-saoguang/FX_PaiJu_ZhuangBei_saoguang", "FX_PaiJu_ZhuangBei_saoguang.png", "play2"],
	];
	for (const [base, page, action] of spineSpecs) {
		const atlas = fs.readFileSync(path.join(ROOT, "assets/card-motion", `${base}.atlas.txt`), "utf8");
		const skel = fs.readFileSync(path.join(ROOT, "assets/card-motion", `${base}.skel`));
		const model = decodeKillCombo(spine, { action }, atlas, skel, { [page]: { width: 1024, height: 1024 } });
		assert.ok(model.data.version.startsWith("4.0."));
		assert.ok(model.animation.duration > 0);
	}
});

test("sourceJudgeMotion constants and geometry match original VUt, GMt, AMt, _ns, and Rns", () => {
	assert.deepEqual(
		{
			flyMs: nativeStackMotion.flyMs,
			getFlyMs: nativeStackMotion.getFlyMs,
			handMs: nativeStackMotion.handMs,
			halfFadeDelayMs: nativeStackMotion.halfFadeDelayMs,
			halfFadeMs: nativeStackMotion.halfFadeMs,
			halfFadeFaceAlpha: nativeStackMotion.halfFadeFaceAlpha,
			halfFadeDescAlpha: nativeStackMotion.halfFadeDescAlpha,
			removeWaitMs: nativeStackMotion.removeWaitMs,
			removeFadeMs: nativeStackMotion.removeFadeMs,
			lightMs: nativeStackMotion.lightMs,
		},
		{
			flyMs: 250,
			getFlyMs: 700,
			handMs: 300,
			halfFadeDelayMs: 550,
			halfFadeMs: 100,
			halfFadeFaceAlpha: 0.4,
			halfFadeDescAlpha: 0.7,
			removeWaitMs: 1550,
			removeFadeMs: 100,
			lightMs: 150,
		}
	);
	assert.deepEqual(
		{
			popMs: nativeJudgeMotion.popMs,
			selfPopMs: nativeJudgeMotion.selfPopMs,
			shrinkMs: nativeJudgeMotion.shrinkMs,
			popScale: nativeJudgeMotion.popScale,
			popOffsetRatio: nativeJudgeMotion.popOffsetRatio,
			endScale: nativeJudgeMotion.endScale,
			watchdogMs: nativeJudgeMotion.watchdogMs,
			phasePopMs: nativeJudgeMotion.phasePopMs,
			pandingFadeDelayMs: nativeJudgeMotion.pandingFadeDelayMs,
			pandingFadeMs: nativeJudgeMotion.pandingFadeMs,
			queueSlideMs: nativeJudgeMotion.queueSlideMs,
			iconBaseSize: nativeJudgeMotion.iconBaseSize,
		},
		{
			popMs: 200,
			selfPopMs: 267,
			shrinkMs: 367,
			popScale: 1.1,
			popOffsetRatio: 0.05,
			endScale: 0.1,
			watchdogMs: 1200,
			phasePopMs: 200,
			pandingFadeDelayMs: 1500,
			pandingFadeMs: 300,
			queueSlideMs: 300,
			iconBaseSize: 68,
		}
	);

	// Fallback anchors in center of arena at 0.87 stack scale (never target portrait size)
	const arenaPlan = judgeEntryPlan(null, { left: 0, top: 0, width: 1280, height: 720 }, 126, 174, false);
	assert.equal(arenaPlan.popMs, 200);
	assert.equal(arenaPlan.shrinkMs, 367);
	assert.ok(Math.abs(arenaPlan.initial.scale - 0.87) < 1e-9);
	assert.ok(Math.abs(arenaPlan.popup.scale - 0.87 * 1.1) < 1e-9);
	assert.ok(Math.abs(arenaPlan.initial.y - arenaPlan.popup.y - (174 * 0.87 * 0.05 + 15 * 0.87)) < 1e-9);

	// Giant/seat-sized or 0.2x originRect is clamped back to 0.87 stackScale centered on rect
	const giantOriginPlan = judgeEntryPlan({ left: 100, top: 50, width: 174, height: 232 }, { width: 1280, height: 720 }, 126, 174, false);
	assert.ok(Math.abs(giantOriginPlan.initial.scale - 0.87) < 1e-9);
	assert.ok(Math.abs(giantOriginPlan.initial.x - (100 + (174 - 126 * 0.87) / 2)) < 1e-9);

	const selfPlan = judgeEntryPlan({ left: 400, top: 300, width: 126 * 0.87, height: 174 * 0.87 }, { width: 1280, height: 720 }, 126, 174, true);
	assert.equal(selfPlan.popMs, 267);
	assert.ok(Math.abs(selfPlan.initial.scale - 0.87) < 1e-9);
	assert.ok(Math.abs(selfPlan.initial.y - selfPlan.popup.y - (174 * 0.87 * 0.05 + 30 * 0.87)) < 1e-9);

	const arrive = judgeArrivalPose({ left: 300, top: 200, width: 36, height: 36 }, 126, 174, 0.1);
	assert.ok(Math.abs(arrive.x + 12.6 / 2 - 318) < 1e-9);
	assert.ok(Math.abs(arrive.y + 17.4 / 2 - 218) < 1e-9);

	const frames = judgeMotionFrames(arenaPlan.initial, arenaPlan.popup, true);
	assert.equal(frames.length, 31);
	assert.ok(frames[15].transform.includes(String(arenaPlan.initial.x + (arenaPlan.popup.x - arenaPlan.initial.x) * sineOut(0.5))));

	// Centered transform-origin: startPose centers card at mark center (318 - 63 = 255, 218 - 87 = 131)
	const popFrames = judgePhasePopFrames({ left: 300, top: 200, width: 36, height: 36 }, { x: 500, y: 240, scale: 0.87 }, 126, 174);
	assert.equal(popFrames[0].transform, "translate(255px,131px) scale(0)");
	assert.equal(popFrames[1].transform, "translate(500px,240px) scale(0.87)");

	assert.deepEqual(resolveOriginalJudgeIcon("lebu", true), { icon: "Decide_LeBuSiShu_S_new.png", spine: "FX_LBSS_icon", yAdjust: 0 });
	assert.deepEqual(resolveOriginalJudgeIcon("bingliang", false), { icon: "DecideBingLiangCunDuan_new.png", spine: "FX_BLCD_icon", yAdjust: 7 });
	assert.deepEqual(resolveOriginalJudgeIcon("shandian", false), { icon: "DecideShanDian_new.png", spine: null, yAdjust: 0 });
	assert.equal(resolveOriginalJudgeIcon("caomu", true), null);

	assert.equal(resolveVCardBarFile("sha"), "sha.png");
	assert.equal(resolveVCardBarFile("sha", "fire"), "sha_fire.png");
	assert.equal(resolveVCardBarFile("sha", ["thunder"]), "sha_thunder.png");
	assert.equal(resolveVCardBarFile("zhibi"), "zhijizhibi.png");
	assert.equal(resolveVCardBarFile("nonexistent_custom_card"), null);
});

function createJudgeHarness() {
	let now = 0,
		serial = 0;
	const timers = new Map(),
		observers = [],
		rafQueue = [],
		spineDraws = [],
		loadedModels = [];
	const env = {
		now: () => now,
		setTimer(fn, ms) {
			const id = ++serial;
			timers.set(id, { fn, time: now + ms });
			return id;
		},
		clearTimer(id) {
			timers.delete(id);
		},
		requestFrame(cb) {
			const id = ++serial;
			rafQueue.push({ id, cb });
			return id;
		},
		cancelFrame(id) {
			const idx = rafQueue.findIndex(item => item.id === id);
			if (idx >= 0) rafQueue.splice(idx, 1);
		},
		Observer: class {
			constructor(fn) {
				this.fn = fn;
				observers.push(this);
			}
			observe() {}
		},
		loadSpine: async () => spine,
		readText: async url => fs.readFileSync(path.join(ROOT, url.replace(/^.*extension\/HH优化\//, "")), "utf8"),
		readBinary: async url => fs.readFileSync(path.join(ROOT, url.replace(/^.*extension\/HH优化\//, ""))),
		loadImage: async () => ({ width: 1024, height: 1024 }),
		createRenderer: canvasEl => ({
			canvas: canvasEl,
			upload(model) {
				model.textures = { mock: true };
				loadedModels.push(model.metadata.action);
			},
			draw(model, time, placement) {
				spineDraws.push({
					action: model.metadata.action,
					time,
					alpha: model.skeleton.color.a,
					placement,
				});
			},
		}),
	};

	function makeNode(rect = {}, initialClasses = []) {
		const classes = new Set(initialClasses);
		const animations = [];
		const n = {
			style: {
				properties: new Map(),
				setProperty(k, v) {
					this.properties.set(k, v);
					this[k] = v;
				},
				removeProperty(k) {
					this.properties.delete(k);
					delete this[k];
				},
			},
			set className(val) {
				classes.clear();
				String(val || "").split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
			},
			get className() {
				return [...classes].join(" ");
			},
			setAttribute() {},
			dataset: {},
			children: [],
			get childNodes() {
				return this.children;
			},
			offsetWidth: rect.width ?? 126,
			offsetHeight: rect.height ?? 174,
			rect: { left: 0, top: 0, width: rect.width ?? 126, height: rect.height ?? 174, ...rect },
			classList: {
				add: (...names) => names.forEach(x => classes.add(x)),
				remove: (...names) => names.forEach(x => classes.delete(x)),
				toggle: (name, force) => {
					const next = force === undefined ? !classes.has(name) : !!force;
					if (next) classes.add(name);
					else classes.delete(name);
					return next;
				},
				contains: x => classes.has(x),
			},
			getBoundingClientRect() {
				return this.rect;
			},
			get isConnected() {
				return !!this.parentNode;
			},
			get firstChild() {
				return this.children[0] || null;
			},
			appendChild(child) {
				if (child.fragment) {
					for (const item of [...child.children]) this.appendChild(item);
					return child;
				}
				child.remove?.();
				this.children.push(child);
				child.parentNode = this;
				return child;
			},
			insertBefore(child, ref) {
				child.remove?.();
				const idx = ref ? this.children.indexOf(ref) : -1;
				if (idx >= 0) this.children.splice(idx, 0, child);
				else this.children.push(child);
				child.parentNode = this;
				return child;
			},
			remove() {
				if (this.parentNode) {
					const list = this.parentNode.children;
					const idx = list.indexOf(this);
					if (idx >= 0) list.splice(idx, 1);
					this.parentNode = null;
				}
			},
			querySelector(sel) {
				if (sel === ".judge-mark > .judge") {
					const jm = this.children.find(c => c.classList.contains("judge-mark"));
					return jm?.children.find(c => c.classList.contains("judge")) || null;
				}
				if (sel === ".judge-mark") return this.children.find(c => c.classList.contains("judge-mark")) || null;
				if (sel === ".hh-judge-queue-arrow") {
					const walk = rootNode => {
						for (const c of rootNode.children) {
							if (c.classList.contains("hh-judge-queue-arrow")) return c;
							const hit = walk(c);
							if (hit) return hit;
						}
						return null;
					};
					return walk(this);
				}
				if (sel === ".hh-judge-status-stamp") return this.children.find(c => c.classList.contains("hh-judge-status-stamp")) || null;
				return null;
			},
			addEventListener() {},
			animate(frames, options) {
				let done = false;
				const anim = {
					frames,
					options,
					canceled: false,
					cancel() {
						this.canceled = true;
						if (timerId != null) env.clearTimer(timerId);
					},
					finish() {
						if (done || this.canceled) return;
						done = true;
						if (timerId != null) env.clearTimer(timerId);
						this.onfinish?.();
					},
				};
				const timerId = options?.duration ? env.setTimer(() => anim.finish(), options.duration) : null;
				animations.push(anim);
				return anim;
			},
			animations,
		};
		return n;
	}

	const docListeners = new Map();
	const doc = {
		baseURI: "http://127.0.0.1:8080/",
		hidden: false,
		body: makeNode({ left: 0, top: 0, width: 1280, height: 720 }),
		createElement: tag => {
			const n = makeNode({ left: 0, top: 0, width: 1280, height: 720 });
			n.tagName = tag.toUpperCase();
			return n;
		},
		addEventListener: (ev, fn) => docListeners.set(ev, fn),
	};
	env.document = doc;

	const arena = makeNode({ left: 0, top: 0, width: 1280, height: 720 });
	arena.ownerDocument = doc;
	const ui = { arena, window: doc.body, thrown: [], updatej() {} };
	const me = makeNode({ left: 30, top: 450, width: 174, height: 232 });
	me.node = { judges: makeNode({ left: 10, top: 420, width: 120, height: 20 }), equips: makeNode({ left: 10, top: 550, width: 146, height: 120 }) };
	const other = makeNode({ left: 800, top: 60, width: 174, height: 232 });
	other.node = { judges: makeNode({ left: 880, top: 270, width: 80, height: 20 }), equips: makeNode({ left: 804, top: 180, width: 146, height: 120 }) };
	const lib = { assetURL: "", config: {}, onover: [], arenaReady: [], card: { bagua: { skills: ["bagua_skill"] } } };
	const game = { me, players: [me, other] };
	const get = { type: c => c?.type || "delay" };
	const _status = {};

	const controller = setupJudgeMotion({ lib, game, ui, get, _status }, env);

	function makeJudgeNode(name, rect = { left: 880, top: 270, width: 36, height: 36 }) {
		const card = makeNode(rect, ["card"]);
		card.name = name;
		card.ownerDocument = doc;
		const jm = makeNode(rect, ["judge-mark"]);
		const j = makeNode(rect, ["judge"]);
		j.parentElement = jm;
		const bg = makeNode(rect, ["back"]);
		jm.appendChild(bg);
		jm.appendChild(j);
		card.appendChild(jm);
		return card;
	}

	function makeCard(name = "lebu", id = "c1") {
		const c = makeNode({ left: 400, top: 500, width: 126, height: 174 }, ["card"]);
		c.name = name;
		c.cardid = id;
		c.type = "delay";
		c.ownerDocument = doc;
		c.copy = (...tags) => {
			const clone = makeNode({ left: 0, top: 0, width: 126, height: 174 }, ["card", ...tags.filter(t => typeof t === "string")]);
			clone.name = name;
			clone._cardid = id;
			clone.ownerDocument = doc;
			if (!tags.includes(false)) c.clone = clone;
			return clone;
		};
		return c;
	}

	function advance(ms) {
		const end = now + ms;
		while (true) {
			const next = [...timers].filter(([, t]) => t.time <= end).sort((a, b) => a[1].time - b[1].time)[0];
			if (!next) break;
			timers.delete(next[0]);
			now = next[1].time;
			next[1].fn();
		}
		now = end;
	}

	async function flushFrames() {
		for (let i = 0; i < 8; i++) await Promise.resolve();
		const batch = rafQueue.splice(0);
		for (const item of batch) item.cb(now);
	}

	return {
		controller,
		lib,
		game,
		ui,
		get,
		_status,
		me,
		other,
		doc,
		timers,
		observers,
		spineDraws,
		loadedModels,
		makeNode,
		makeJudgeNode,
		makeCard,
		advance,
		flushFrames,
	};
}

test("judgeMotion handlesMoveDelete + placed single flight, captures central clone, and cleans up on watchdog", () => {
	const h = createJudgeHarness();
	const card = h.makeCard("lebu", "lebu-1");
	// playerThrow is no longer hijacked so card enters central stack normally
	const stackClone = card.copy("thrown");
	assert.equal(h.controller.prepareClone(card, stackClone, h.me), false);

	// Inside addJudge, moveDelete calls handlesMoveDelete -> captures central clone without duplicate 700ms flight
	stackClone.rect = { left: 560, top: 250, width: 126 * 0.87, height: 174 * 0.87 };
	h.ui.arena.appendChild(stackClone);
	h.ui.thrown.push(stackClone);
	h._status.event = { name: "addJudge", card, cards: [card], player: h.other };
	assert.equal(h.controller.handlesMoveDelete(stackClone, h.other), true);
	assert.equal(stackClone.parentNode, h.ui.arena);

	const jNode = h.makeJudgeNode("lebu", { left: 900, top: 270, width: 45, height: 45 });
	h.other.node.judges.appendChild(jNode);
	assert.equal(h.controller.placed(card, [card], h.other), true);
	// Old central clone was consumed and replaced by a single two-stage flight clone
	assert.equal(stackClone.parentNode, null);
	assert.equal(card.clone, undefined);
	assert.equal(h.controller.activeCount, 1);
	assert.equal(jNode.classList.contains("hh-judge-waiting"), true);

	// Stage 1 (200ms) + Stage 2 (367ms sineOut)
	h.advance(200);
	assert.equal(h.controller.activeCount, 1);
	h.advance(367);
	assert.equal(h.controller.activeCount, 0);
	assert.equal(jNode.classList.contains("hh-judge-waiting"), false);

	// Direct transfer without clone starts flight cleanly at central stack and respects 1200ms watchdog.
	const sd = h.makeCard("shandian", "sd-1");
	h._status.event = { name: "addJudge", player: h.other };
	const sdNode = h.makeJudgeNode("shandian");
	h.me.node.judges.appendChild(sdNode);
	assert.equal(h.controller.placed(sd, [sd], h.me), true);
	assert.equal(h.controller.activeCount, 1);
	assert.equal(sdNode.classList.contains("hh-judge-waiting"), true);
	h.advance(1200);
	assert.equal(h.controller.activeCount, 0);
	assert.equal(sdNode.classList.contains("hh-judge-waiting"), false);
});

test("judgeMotion decorates original judge icons, queue arrows, removal slide, Spine loops, panding, and equip saoguang", async () => {
	const h = createJudgeHarness();
	const lebu = h.makeJudgeNode("lebu", { left: 20, top: 420, width: 36, height: 36 });
	const bl = h.makeJudgeNode("bingliang", { left: 60, top: 420, width: 36, height: 36 });
	h.me.node.judges.insertBefore(bl, h.me.node.judges.firstChild);
	h.me.node.judges.insertBefore(lebu, h.me.node.judges.firstChild);

	h.controller.decorateJudgeZone(h.me);
	await h.flushFrames();

	const lebuIcon = lebu.querySelector(".judge-mark > .judge");
	const blIcon = bl.querySelector(".judge-mark > .judge");
	assert.match(lebuIcon.style.backgroundImage, /Decide_LeBuSiShu_S_new\.png/);
	assert.match(blIcon.style.backgroundImage, /Decide_BingLiangCunDuan_S_new\.png/);
	assert.equal(lebu.classList.contains("hh-judge-original"), true);
	const loopDraw = h.spineDraws.find(d => d.action === "play");
	assert.ok(loopDraw && Math.abs(loopDraw.placement.scale - 36 / 68) < 1e-9);
	assert.equal(lebu.classList.contains("hh-judge-queue-head"), true);
	assert.equal(bl.classList.contains("hh-judge-queue-wait"), true);
	assert.equal(lebu.querySelector(".hh-judge-queue-arrow").classList.contains("is-light"), true);
	assert.equal(bl.querySelector(".hh-judge-queue-arrow").classList.contains("is-gray"), true);
	assert.equal(lebu.classList.contains("hh-judge-spine-active"), true);
	assert.equal(bl.classList.contains("hh-judge-spine-active"), true);

	// Simulate removal of head and verify slide animation + arrow removal on remaining node
	lebu.remove();
	bl.rect = { left: 20, top: 420, width: 36, height: 36 };
	h.observers[0].fn([{ removedNodes: [lebu] }]);
	assert.equal(bl.animations.length, 1);
	assert.equal(bl.animations[0].options.duration, 300);
	assert.equal(bl.querySelector(".hh-judge-queue-arrow"), null);

	// Phase judge pop-out and WuXie cancellation stamp update
	const thrown = h.makeNode({ left: 500, top: 240, width: 126, height: 174 }, ["card", "thrown"]);
	thrown.ownerDocument = h.doc;
	h.ui.arena.appendChild(thrown);
	thrown.tx = 500;
	let endHandler;
	h._status.event = {
		name: "executeDelayCardEffect",
		cancelled: false,
		pushHandler(fn) {
			endHandler = fn;
		},
	};
	assert.equal(h.controller.playPhaseJudge(h.me, { name: "bingliang" }, thrown), true);
	await h.flushFrames();
	assert.equal(thrown.animations.length, 1);
	assert.equal(thrown.animations[0].options.duration, 200);
	assert.equal(thrown.style.transformOrigin, undefined);
	assert.equal(thrown.querySelector(".hh-judge-status-stamp").dataset.status, "0");

	h._status.event.cancelled = true;
	endHandler(h._status.event, { state: "end" });
	assert.equal(thrown.querySelector(".hh-judge-status-stamp").dataset.status, "2");

	// Pending stamp -> panding.skel result with 1500ms hold + 300ms fade
	assert.equal(h.controller.playJudgePending(thrown), true);
	assert.equal(thrown.querySelector(".hh-judge-status-stamp").dataset.status, "0");
	assert.equal(h.controller.playJudgeResult(thrown, false), true);
	assert.equal(thrown.querySelector(".hh-judge-status-stamp"), null);
	await h.flushFrames();
	h.advance(1650);
	await h.flushFrames();
	const fadeDraw = h.spineDraws.findLast(d => d.action === "play2");
	assert.ok(fadeDraw);
	assert.ok(Math.abs(fadeDraw.alpha - 0.5) < 0.05);

	// Equipment saoguang full vs half
	const fullStrip = h.makeNode({ left: 10, top: 550, width: 146, height: 30 }, ["card"]);
	fullStrip.name = "bagua";
	h.me.node.equips.appendChild(fullStrip);
	assert.equal(h.controller.playEquipSaoGuang(h.me, "bagua_skill"), true);
	await h.flushFrames();
	assert.ok(h.loadedModels.includes("play"));

	const halfStrip = h.makeNode({ left: 80, top: 610, width: 73, height: 30 }, ["card", "hh-equip-half"]);
	halfStrip.name = "chitu";
	h.me.node.equips.appendChild(halfStrip);
	assert.equal(h.controller.playEquipSaoGuang(h.me, "chitu"), true);
	await h.flushFrames();
	assert.ok(h.loadedModels.includes("play2"));

	for (const fn of h.lib.onover) fn();
	assert.equal(h.controller.activeCount, 0);
	assert.equal(h.controller.activeSpineCount, 0);
});

test("layout.clearout follows HalfFade + 1550ms wait + 100ms fade removal", () => {
	const timers = [];
	const origSetTimeout = globalThis.setTimeout;
	globalThis.setTimeout = (fn, ms, ...args) => {
		timers.push({ fn: () => fn(...args), ms });
		return timers.length;
	};
	try {
		const queued = [];
		const context = vm.createContext({
			lib: { config: {} },
			game: {},
			ui: { thrown: [] },
			nativeStackMotion: { removeWaitMs: 1550, removeFadeMs: 100 },
			decadeUI: {
				queueNextFrameTick: fn => queued.push(fn),
				layoutDiscard: () => {},
			},
			setTimeout: globalThis.setTimeout,
		});
		const layoutSrc = fs.readFileSync(path.join(ROOT, "src/core/layout.js"), "utf8");
		const clearoutBody = layoutSrc.slice(layoutSrc.indexOf("clearout(card) {"), layoutSrc.indexOf("/**\r\n\t\t * 防抖") >= 0 ? layoutSrc.indexOf("/**\r\n\t\t * 防抖") : layoutSrc.indexOf("/**\n\t\t * 防抖"));
		const clearout = vm.runInContext(`({ ${clearoutBody} }).clearout`, context);
		let removed = false;
		const classes = new Set();
		const card = {
			isConnected: true,
			classList: { add: x => classes.add(x), contains: x => classes.has(x) },
			remove() {
				removed = true;
			},
		};
		clearout(card);
		assert.equal(classes.has("invalided"), true);
		assert.equal(timers[0].ms, 1550);
		clearout(card); // deduplicated
		assert.equal(timers.length, 1);
		timers[0].fn();
		assert.equal(classes.has("hh-stack-removing"), true);
		assert.equal(timers[1].ms, 100);
		timers[1].fn();
		assert.equal(removed, true);
	} finally {
		globalThis.setTimeout = origSetTimeout;
	}
});

test("drawMotion preserves source card scale when local player gains a public central card", () => {
	let now = 0,
		next = 0;
	const timers = new Map(),
		animations = [];
	const env = {
		setTimer: (fn, ms) => {
			const id = ++next;
			timers.set(id, { fn, time: now + ms });
			return id;
		},
		clearTimer: id => timers.delete(id),
		Observer: class {
			observe() {}
		},
	};
	const node = box => {
		const classes = new Set(["card"]);
		return {
			style: { opacity: "", transition: "" },
			children: [],
			offsetWidth: box.width || 126,
			offsetHeight: box.height || 174,
			box: { left: 0, top: 0, width: 126, height: 174, ...box },
			classList: { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x) },
			getBoundingClientRect() {
				return this.box;
			},
			appendChild(child) {
				this.children.push(child);
				child.parentNode = this;
				return child;
			},
			remove() {
				if (this.parentNode) {
					this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
					this.parentNode = null;
				}
			},
			animate(frames, options) {
				const a = { frames, options, cancel() {}, finish() { this.onfinish?.(); } };
				animations.push(a);
				return a;
			},
		};
	};
	const arena = node({ width: 1280, height: 720 });
	const hand = node({ left: 200, top: 500, width: 600, height: 174 });
	const me = node({ left: 20, top: 450, width: 174, height: 232 });
	me.node = { handcards1: hand };
	const card = node({ left: 400, top: 500, width: 126, height: 174 });
	card.copy = () => node({});
	const publicClone = node({ left: 540, top: 240, width: 126 * 0.87, height: 174 * 0.87 });
	arena.appendChild(publicClone);
	card.clone = publicClone;

	const dui = { boundsCaches: { arena: { cardWidth: 126, cardHeight: 174, cardScale: 1 } } };
	env.getDui = () => dui;
	const controller = setupDrawMotion({ lib: { config: {}, onover: [] }, game: { me }, ui: { arena, thrown: [] }, get: { position: () => "o" }, _status: {} }, env);

	assert.equal(controller.prepareHand([card], null, { animate: "gain2" }), true);
	hand.appendChild(card);
	controller.settleHand(card);
	assert.equal(animations.length, 1);
	assert.equal(animations[0].frames[0].transform, "translate(540px,240px) scale(0.87)");
	assert.equal(animations[0].frames.at(-1).transform, "translate(400px,500px) scale(1)");
	animations[0].finish();
});

test("source-card-motion.css separates stack 250ms and fly-get 700ms transitions and blocks child transition bubbling", () => {
	const decMod = fs.readFileSync(path.join(ROOT, "src/core/decadeModule.js"), "utf8");
	const origIdx = decMod.indexOf("src/styles/original-cards.css");
	const motionIdx = decMod.indexOf("src/styles/source-card-motion.css");
	assert.ok(origIdx > 0 && motionIdx > origIdx);

	const css = fs.readFileSync(path.join(ROOT, "src/styles/source-card-motion.css"), "utf8");
	const stackRuleMatch = css.match(/#arena > \.card\.thrown\.hh-stack-card[^{]*\{([^}]*)\}/);
	assert.ok(stackRuleMatch, "missing .hh-stack-card transition rule");
	assert.ok(stackRuleMatch[1].includes("transform 250ms cubic-bezier(0.39, 0.575, 0.565, 1)"));
	assert.ok(!stackRuleMatch[1].includes("opacity 100ms linear"));

	for (const token of [
		"#arena > .card.thrown.hh-card-fly-get",
		"#arena > .card.thrown:is(.drawingcard, .gainingcard)",
		".linexy:not(.drag)",
		"transform 700ms cubic-bezier(0.39, 0.575, 0.565, 1)",
		"300ms cubic-bezier(0.39, 0.575, 0.565, 1)",
		"#arena > .card.thrown:not(.hh-skill2025-vcard-bar)::before",
		"#arena > .card.thrown:not(.invalided) > .card-mask",
		"transition: none;",
		"normalcard_selected2.png",
		"card_mask_face.png",
		"change_card_bg2.png",
		"opacity: 0.4;",
		"opacity: 0.7;",
		"opacity 100ms linear 550ms",
		".hh-stack-removing",
		".hh-vcard-bar",
		".hh-judge-status-stamp",
		".hh-judge-original > .judge-mark > .judge",
		"background-size: 62% 65%",
		".hh-judge-queue-arrow",
		"right: 2px;",
		"width: 11px;",
	]) {
		assert.ok(css.includes(token), `missing CSS rule/token: ${token}`);
	}

	const cardUtils = fs.readFileSync(path.join(ROOT, "src/ui/card-utils.js"), "utf8");
	assert.ok(cardUtils.includes("game.hhJudgeMotion.playJudgePending"));
	assert.ok(cardUtils.includes("game.hhJudgeMotion.playJudgeResult"));
	assert.ok(cardUtils.includes("resolveVCardBarFile"));
});

test("CARD_ANIMATION, cardMoveTo, playerThrowordered2, and playerPhaseJudge preserve original speed classes and delays", () => {
	assert.equal(CARD_ANIMATION.MOVE_DELETE_DELAY, 700);
	assert.equal(CARD_ANIMATION.TRANSITION_DURATION, 460);

	const makeClassList = initial => {
		const set = new Set(initial);
		return {
			add: (...xs) => xs.forEach(x => set.add(x)),
			remove: (...xs) => xs.forEach(x => set.delete(x)),
			contains: x => set.has(x),
		};
	};

	const overridesSrc = fs.readFileSync(path.join(ROOT, "src/overrides/card/overrides.js"), "utf8");
	assert.ok(overridesSrc.includes("game.hhJudgeMotion?.handlesMoveDelete?.(this, player)"));
	const cardMoveToSrc = overridesSrc
		.slice(overridesSrc.indexOf("export function cardMoveTo("), overridesSrc.indexOf("/**\r\n * 卡牌移动删除") >= 0 ? overridesSrc.indexOf("/**\r\n * 卡牌移动删除") : overridesSrc.indexOf("/**\n * 卡牌移动删除"))
		.replace("export function cardMoveTo", "function cardMoveTo");
	const arenaBounds = { updated: true, cardWidth: 126, cardHeight: 174, cardScale: 0.8 };
	const cardCtx = vm.createContext({
		window: { decadeUI: { boundsCaches: { arena: arenaBounds } } },
		game: { me: {} },
		applyCardBorder() {},
	});
	const cardMoveTo = vm.runInContext(`${cardMoveToSrc}; cardMoveTo`, cardCtx);
	const movedCard = {
		name: "sha",
		style: {},
		classList: makeClassList(["card", "thrown", "hh-stack-card"]),
	};
	const targetPlayer = { cacheWidth: 174, cacheHeight: 232, cacheLeft: 100, cacheTop: 80 };
	cardMoveTo.call(movedCard, targetPlayer);
	assert.equal(movedCard.classList.contains("hh-card-fly-get"), true);
	assert.equal(movedCard.classList.contains("hh-stack-card"), false);

	const movementSrc = fs.readFileSync(path.join(ROOT, "src/overrides/player/card-movement.js"), "utf8");
	const endIdx = movementSrc.indexOf("export function playerAddVirtualJudge(");
	const prevCommentIdx = movementSrc.lastIndexOf("/**", endIdx);
	const movementSlice = movementSrc
		.slice(movementSrc.indexOf("export function playerThrowordered2("), prevCommentIdx)
		.replaceAll("export function", "function");
	const delays = [];
	const duiMock = {
		boundsCaches: { arena: { updated: true, width: 1280, height: 720, cardWidth: 126, cardHeight: 174, cardScale: 0.87 } },
		element: { create: cls => ({ className: cls }) },
		tryAddPlayerCardUseTag() {},
		queueNextFrameTick() {},
		layoutDiscard() {},
		delay: ms => delays.push(ms),
	};
	const moveCtx = vm.createContext({
		_status: { connectMode: false, event: {} },
		game: {
			me: {},
			hhJudgeMotion: { enabled: true, show: () => false, playPhaseJudge() {} },
			addVideo() {},
			createCard: name => ({ name }),
		},
		get: { cardInfo: () => [] },
		ui: {
			thrown: [],
			arena: { appendChild: el => el },
		},
		getDui: () => duiMock,
		applyCardBorder() {},
	});
	const hooks = vm.runInContext(`${movementSlice}; ({ playerThrowordered2, playerPhaseJudge })`, moveCtx);
	const actor = { cacheWidth: 174, cacheHeight: 232, cacheLeft: 40, cacheTop: 50, checkBoundsCache() {}, $throw: () => ({}) };

	const stackCard = {
		style: {},
		classList: makeClassList(["card", "hh-card-fly-get"]),
		querySelector: () => null,
		appendChild: ch => ch,
	};
	hooks.playerThrowordered2.call(actor, stackCard);
	assert.equal(stackCard.classList.contains("thrown"), true);
	assert.equal(stackCard.classList.contains("hh-stack-card"), true);
	assert.equal(stackCard.classList.contains("hh-card-fly-get"), false);

	const fixedCard = {
		fixed: true,
		style: {},
		classList: makeClassList(["card"]),
		querySelector: () => null,
		appendChild: ch => ch,
	};
	hooks.playerThrowordered2.call(actor, fixedCard);
	assert.equal(fixedCard.classList.contains("hh-stack-card"), false);

	const fakeCardSym = Symbol("card");
	hooks.playerPhaseJudge.call(actor, { name: "lebu", cardSymbol: fakeCardSym, [fakeCardSym]: { cards: [{}] } });
	assert.deepEqual(delays, [451]);
});

test("cardMoveTo cancels clearout timer and clearout aborts when card becomes fixed", () => {
	const overridesSrc = fs.readFileSync(path.join(ROOT, "src/overrides/card/overrides.js"), "utf8");
	assert.ok(overridesSrc.includes("game.hhJudgeMotion?.handlesMoveDelete?.(this, player)"));
	const cardMoveToSrc = overridesSrc
		.slice(
			overridesSrc.indexOf("export function cardMoveTo("),
			overridesSrc.indexOf("/**\r\n * 卡牌移动删除") >= 0
				? overridesSrc.indexOf("/**\r\n * 卡牌移动删除")
				: overridesSrc.indexOf("/**\n * 卡牌移动删除")
		)
		.replace("export function cardMoveTo", "function cardMoveTo");
	const clearedIds = [];
	const cardCtx = vm.createContext({
		window: { decadeUI: { boundsCaches: { arena: { updated: true, cardWidth: 126, cardHeight: 174, cardScale: 0.87 } } } },
		game: { me: {} },
		applyCardBorder() {},
		clearTimeout: id => clearedIds.push(id),
	});
	const cardMoveTo = vm.runInContext(`${cardMoveToSrc}; cardMoveTo`, cardCtx);
	const classes = new Set(["card", "thrown", "hh-stack-card", "invalided", "hh-stack-removing"]);
	const card = {
		name: "shunshou",
		_hhClearTimer: 42,
		style: {},
		classList: {
			add: (...xs) => xs.forEach(x => classes.add(x)),
			remove: (...xs) => xs.forEach(x => classes.delete(x)),
			contains: x => classes.has(x),
		},
	};
	cardMoveTo.call(card, { cacheWidth: 174, cacheHeight: 232, cacheLeft: 10, cacheTop: 20 });
	assert.deepEqual(clearedIds, [42]);
	assert.equal(card._hhClearTimer, null);
	assert.equal(card.fixed, true);
	assert.equal(classes.has("hh-card-fly-get"), true);
	assert.equal(classes.has("hh-stack-card"), false);
	assert.equal(classes.has("invalided"), false);
	assert.equal(classes.has("hh-stack-removing"), false);

	const timers = [];
	const origSetTimeout = globalThis.setTimeout;
	globalThis.setTimeout = (fn, ms, ...args) => {
		timers.push({ fn: () => fn(...args), ms });
		return timers.length;
	};
	try {
		const context = vm.createContext({
			lib: { config: {} },
			game: {},
			ui: { thrown: [] },
			nativeStackMotion: { removeWaitMs: 1550, removeFadeMs: 100 },
			decadeUI: { queueNextFrameTick() {}, layoutDiscard() {} },
			setTimeout: globalThis.setTimeout,
		});
		const layoutSrc = fs.readFileSync(path.join(ROOT, "src/core/layout.js"), "utf8");
		const clearoutBody = layoutSrc.slice(
			layoutSrc.indexOf("clearout(card) {"),
			layoutSrc.indexOf("/**\r\n\t\t * 防抖") >= 0 ? layoutSrc.indexOf("/**\r\n\t\t * 防抖") : layoutSrc.indexOf("/**\n\t\t * 防抖")
		);
		const clearout = vm.runInContext(`({ ${clearoutBody} }).clearout`, context);
		let removed = false;
		const c2 = new Set();
		const targetCard = {
			isConnected: true,
			fixed: false,
			classList: { add: x => c2.add(x), contains: x => c2.has(x) },
			remove() {
				removed = true;
			},
		};
		clearout(targetCard);
		targetCard.fixed = true;
		timers[0].fn();
		assert.equal(c2.has("hh-stack-removing"), false);
		assert.equal(targetCard._hhClearTimer, null);
		assert.equal(removed, false);
	} finally {
		globalThis.setTimeout = origSetTimeout;
	}
});

test("drawLine and playerLine match original 500ms/400ms sineOut DirectionLine timings without stall", () => {
	const cfgSrc = fs
		.readFileSync(path.join(ROOT, "src/effects/config.js"), "utf8")
		.replace(/^\s*import\s+[^;]+;\s*$/gm, "")
		.replace(/^\s*export\s+/gm, "");
	const lineSrc = fs
		.readFileSync(path.join(ROOT, "src/effects/line.js"), "utf8")
		.replace(/^\s*import\s+[^;]+;\s*$/gm, "")
		.replace("export function drawLine", "function drawLine");

	let mobile = false;
	const added = [];
	const lineCtx = vm.createContext({
		decadeUI: {
			isMobile: () => mobile,
			animate: {
				add(fn, ctxFlag, source, target) {
					added.push({ fn, source, target });
				},
			},
			get: { lerp: (a, b, t) => a + (b - a) * t },
		},
	});
	const { CONFIG, drawLine } = vm.runInContext(`${cfgSrc}\n${lineSrc}\n({ CONFIG, drawLine })`, lineCtx);
	assert.equal(CONFIG.LINE_SPEED, 500);
	assert.equal(CONFIG.LINE_SPEED_MOBILE, 400);
	assert.equal(CONFIG.LINE_DELAY, 0);

	// Desktop: 500ms expand + 500ms retract (no stall)
	drawLine([0, 0, 100, 200]);
	const desktopTask = added[0];
	const state = {};
	const draws = [];
	const step = dt =>
		desktopTask.fn.call(state, desktopTask.source, desktopTask.target, {
			deltaTime: dt,
			context: {},
			drawLine(x1, y1, x2, y2, color, width) {
				draws.push({ x1, y1, x2, y2, color, width });
			},
		});

	// Clamped deltaTime: 500ms hitch advances by max 100ms
	assert.equal(step(500), false);
	assert.equal(state.elapsed, 100);
	for (let i = 0; i < 4; i++) assert.equal(step(100), false);
	// At 500ms expand finishes (head=1, tail=0) and transitions smoothly into retract at 600ms (no stall)
	assert.equal(step(100), false);
	assert.ok(draws.at(-1).x1 > 0, `expected immediate retract tail > 0, got ${draws.at(-1).x1}`);
	assert.equal(draws.at(-1).x2, 100);
	for (let i = 0; i < 3; i++) assert.equal(step(100), false);
	assert.equal(step(100), true);

	// Mobile: 400ms expand + 400ms retract
	mobile = true;
	drawLine([0, 0, 100, 0]);
	const mobileTask = added[1];
	const mState = {};
	const mStep = dt =>
		mobileTask.fn.call(mState, mobileTask.source, mobileTask.target, {
			deltaTime: dt,
			context: {},
			drawLine() {},
		});
	for (let i = 0; i < 7; i++) assert.equal(mStep(100), false);
	assert.equal(mStep(100), true);

	// playerLine: injects 1500/1200 duration only when default zhishixian and no explicit duration
	const animSrc = fs.readFileSync(path.join(ROOT, "src/overrides/player/animations.js"), "utf8");
	const playerLineSrc = animSrc
		.slice(
			animSrc.indexOf("export function playerLine("),
			animSrc.indexOf("/**\r\n * 死亡后覆写") >= 0 ? animSrc.indexOf("/**\r\n * 死亡后覆写") : animSrc.indexOf("/**\n * 死亡后覆写")
		)
		.replace("export function playerLine", "function playerLine");

	const calls = [];
	const broadcasts = [];
	let zhishixian = "default";
	let isMob = false;
	const animCtx = vm.createContext({
		CONFIG,
		lib: {
			get config() {
				return { zhishixian };
			},
		},
		get: {
			itemtype: x => x?.type,
			objtype: x => (x instanceof HTMLElementMock ? "div" : typeof x),
		},
		game: {
			me: null,
			broadcast(fn, p, t, c) {
				broadcasts.push(c);
			},
			addVideo() {},
			linexy(coords, cfg, flag) {
				calls.push({ coords, cfg, flag });
			},
		},
		getDui: () => ({
			boundsCaches: { hand: { check() {}, y: 500 } },
			isMobile: () => isMob,
		}),
		ui: { arena: { offsetWidth: 1280 } },
	});
	class HTMLElementMock {}
	animCtx.HTMLElementMock = HTMLElementMock;
	const playerLine = vm.runInContext(`${playerLineSrc}; playerLine`, animCtx);
	const p1 = { type: "player", cacheLeft: 10, cacheTop: 20, cacheWidth: 100, cacheHeight: 150, checkBoundsCache() {}, dataset: { position: 0 } };
	const p2 = { type: "player", cacheLeft: 300, cacheTop: 20, cacheWidth: 100, cacheHeight: 150, checkBoundsCache() {}, dataset: { position: 1 } };

	playerLine.call(p1, p2);
	playerLine.call(p1, p2, "fire");
	playerLine.call(p1, p2, { color: "green", dashed: true });
	playerLine.call(p1, p2, "drag");
	playerLine.call(p1, p2, { duration: 900 });
	isMob = true;
	playerLine.call(p1, p2);
	zhishixian = "Jinlong";
	playerLine.call(p1, p2, "fire");

	const plain = v => (v && typeof v === "object" ? { ...v } : v);
	assert.deepEqual(plain(calls[0].cfg), { duration: 1500 });
	assert.deepEqual(plain(calls[1].cfg), { color: "fire", duration: 1500 });
	assert.deepEqual(plain(calls[2].cfg), { color: "green", dashed: true, duration: 1500 });
	assert.equal(calls[3].cfg, "drag");
	assert.deepEqual(plain(calls[4].cfg), { duration: 900 });
	assert.deepEqual(plain(calls[5].cfg), { duration: 1200 });
	assert.equal(calls[6].cfg, "fire");
	assert.equal(broadcasts[1], "fire");
});

test("dialog card transitions, fallback hand draws, and fallback delayRemoveCards match original speeds", () => {
	const zoneSrc = fs.readFileSync(path.join(ROOT, "src/ui/sourceZoneDialog.js"), "utf8");
	assert.ok(zoneSrc.includes('"left 300ms linear, top 300ms linear"'));

	const moveSrc = fs.readFileSync(path.join(ROOT, "src/ui/sourceMoveDialog.js"), "utf8");
	assert.ok(moveSrc.includes('"left 150ms linear, top 150ms linear, transform 150ms linear"'));

	const layoutUtilsSrc = fs.readFileSync(path.join(ROOT, "src/ui/layout-utils.js"), "utf8");
	assert.ok(layoutUtilsSrc.includes('"transform 300ms cubic-bezier(0.39, 0.575, 0.565, 1)"'));
	assert.ok(!layoutUtilsSrc.includes("400ms ease-out"));

	const cardMoveSrc = fs.readFileSync(path.join(ROOT, "src/overrides/player/card-movement.js"), "utf8");
	const matches = cardMoveSrc.match(/_dui\.delayRemoveCards\(cards,\s*800,\s*400\)/g) || [];
	assert.equal(matches.length, 3);
	assert.equal(cardMoveSrc.includes("delayRemoveCards(cards, 460, 220)"), false);
});
