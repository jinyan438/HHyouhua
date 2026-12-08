import assert from "node:assert/strict";
import test from "node:test";
import { domFixture } from "./helpers/catalog-dom.mjs";
import { openSourceMarkWindow, closeSourceMarkWindow, isSourceCardMark } from "../src/ui/sourceMarkWindow.js";

function fixture({ privateText = "", paused = false, count = 2, heading = true } = {}) {
	const dom = domFixture(), { document: doc } = dom;
	const observers = [];
	class Observer {
		constructor(callback) { this.callback = callback; observers.push(this); }
		observe() {}
		disconnect() { this.disconnected = true; }
	}
	doc.defaultView = { innerWidth: 1280, innerHeight: 583, MutationObserver: Observer, ResizeObserver: Observer,
		addEventListener: doc.addEventListener, removeEventListener: doc.removeEventListener };
	const arena = doc.createElement("div"); arena.clientWidth = 1280; arena.clientHeight = 583;
	doc.body.appendChild(arena);
	const calls = { intro: 0, pause: 0, resume: 0, close: 0, onclose: 0 };
	const _status = { paused2: paused, event: { name: "chooseButtonTarget" } };
	const originalSelection = { buttons: [{}], cards: [{}], targets: [{}] };
	const previous = doc.createElement("div"); arena.appendChild(previous);
	const ui = { arena, dialog: previous, selected: originalSelection };
	const mark = doc.createElement("div"); mark.className = "card mark hh-source-mark other-skill";
	mark.dataset.hhSourceMark = "gold"; mark.skill = "maihuo_effect";
	const cards = Array.from({ length: count }, () => {
		const node = doc.createElement("div"); node.className = "card button hh-original-card"; node.link = {};
		return node;
	});
	let intro;
	const get = { translation: () => "埋祸", nodeintro(node, simple, input) {
		calls.intro++;
		assert.equal(node, mark); assert.equal(simple, false); assert.equal(input.clientX, 12);
		intro = doc.createElement("div"); intro.className = "dialog";
		intro.contentContainer = doc.createElement("div"); intro.contentContainer.className = "content-container";
		intro.content = doc.createElement("div"); intro.content.className = "content";
		intro.contentContainer.appendChild(intro.content); intro.appendChild(intro.contentContainer);
		if (heading) {
			const caption = doc.createElement("div"); caption.className = "caption"; caption.textContent = "埋祸"; intro.content.appendChild(caption);
		}
		if (privateText) {
			const wrapper = doc.createElement("div"); wrapper.className = "caption";
			const text = doc.createElement("div"); text.className = "text"; text.textContent = privateText;
			wrapper.appendChild(text); intro.content.appendChild(wrapper);
		} else {
			const buttons = doc.createElement("div"); buttons.className = "buttons"; buttons.append(...cards); intro.content.appendChild(buttons);
		}
		intro.open = function() { arena.appendChild(this); ui.dialog = this; };
		intro.close = function() { calls.close++; this.remove(); };
		intro._onclose = () => calls.onclose++;
		return intro;
	} };
	const game = { pause2() { calls.pause++; _status.paused2 = true; }, resume2() { calls.resume++; _status.paused2 = false; } };
	const context = { lib: {}, game, ui, get, _status };
	return { ...dom, context, mark, cards, calls, observers, previous, get intro() { return intro; },
		open: () => openSourceMarkWindow(mark, { clientX: 12 }, context) };
}

test("gold mark viewer retains the native card nodes and pending selection, with a single Close action", () => {
	const h = fixture(), selected = h.context.ui.selected, event = h.context._status.event;
	const view = h.open();
	assert.equal(view.dataset.winStyle, "2");
	assert.ok(view.classList.contains("hh-skill2025-mark-view"));
	assert.equal(view.querySelector(".hh-mark-view-close").textContent, "关闭");
	assert.equal(view.querySelector(".hh-skill2025-hide-btn").style.display, "none");
	assert.deepEqual(view.querySelectorAll(".button.card"), h.cards);
	assert.ok(h.cards.every(node => node.classList.contains("noclick") && !node.classList.contains("selectable")));
	assert.equal(h.context.ui.selected, selected); assert.equal(h.context._status.event, event);
	view.querySelector(".hh-mark-view-close").emit("click");
	view.close();
	assert.equal(h.calls.pause, 1); assert.equal(h.calls.resume, 1); assert.equal(h.calls.close, 1); assert.equal(h.calls.onclose, 1);
	assert.equal(h.context.ui.dialog, h.previous);
	assert.equal(h.context.ui.arena.querySelector(".hh-mark-view-layer"), null);
	assert.ok(h.observers.every(observer => observer.disconnected));
});

test("private mark intros keep their native explanatory text without inspecting hidden stored cards", () => {
	const h = fixture({ privateText: "有2张扣置的牌" });
	Object.defineProperty(h.mark, "storage", { get() { throw Error("hidden storage must not be read"); } });
	const view = h.open();
	assert.equal(view.querySelectorAll(".button.card").length, 0);
	assert.equal(view.querySelector(".hh-mark-view-notes").textContent, "有2张扣置的牌");
	closeSourceMarkWindow(h.context.ui.arena);
});

test("read-only window taps stop before the arena without closing or resuming the choice", () => {
	const h = fixture(), view = h.open();
	assert.equal(view.emit('click').stopped, true);
	const tap = view.emit('touchend');
	assert.equal(tap.stopped, true); assert.equal(tap.defaultPrevented, true);
	assert.equal(view.isConnected, true); assert.equal(h.calls.resume, 0);
	view.close(); assert.equal(h.calls.resume, 1);
});

test("a count-only expansion mark displays a card row and replaces it when native async cards arrive", () => {
	const h = fixture({ privateText: '共有三张牌' }), owner = h.document.createElement('div'), marks = h.document.createElement('div');
	owner.appendChild(marks); marks.appendChild(h.mark);
	owner.getExpansions = () => [{}, {}, {}];
	h.context.ui.create = { card() { const node = h.document.createElement('div'); node.className = 'card'; return node; } };
	const view = h.open();
	assert.equal(view.querySelectorAll('.button.card').length, 3);
	assert.ok(view.querySelectorAll('.button.card').every(card => card.classList.contains('infohidden')));
	const native = h.document.createElement('div'); native.className = 'button card'; view.content.appendChild(native);
	h.observers[0].callback();
	assert.deepEqual(view.querySelectorAll('.button.card'), [native]);
	assert.equal(view.querySelector('.hh-mark-view-fallback'), null);
	view.close(); assert.equal(h.calls.resume, 1);
});

test("Escape and touch Close clean up once without resuming a game paused before the viewer", () => {
	const h = fixture({ paused: true });
	const view = h.open();
	h.document.emit("keydown", { key: "Escape" });
	assert.equal(view.isConnected, false); assert.equal(h.calls.pause, 0); assert.equal(h.calls.resume, 0);
	const next = h.open(); next.querySelector(".hh-mark-view-close").emit("touchend");
	assert.equal(next.isConnected, false); assert.equal(h.calls.onclose, 2); assert.equal(h.calls.resume, 0);
});

test("a native intro without its own heading keeps the private explanation in the body", () => {
	const h = fixture({ heading: false, privateText: "仅可查看存牌数量" });
	const view = h.open();
	assert.equal(view.querySelector(".hh-skill2025-title").textContent, "埋祸");
	assert.equal(view.querySelector(".hh-mark-view-notes").textContent, "仅可查看存牌数量");
	view.close();
});

test("replacing or dismissing the viewer releases its own pause and native popup callback", () => {
	const h = fixture({ paused: true });
	let oldPopupRemoved = 0;
	h.context._status.removePop = () => oldPopupRemoved++;
	const first = h.open();
	assert.equal(oldPopupRemoved, 1);
	assert.equal(h.context._status.removePop(h.mark), false);
	const second = h.open();
	assert.equal(first.isConnected, false); assert.equal(second.isConnected, true);
	h.context._status.removePop();
	assert.equal(second.isConnected, false); assert.equal(h.context._status.removePop, undefined);
	assert.equal(h.calls.pause, 2); assert.equal(h.calls.resume, 2);
});

test("gray state marks and dragged clicks retain the ordinary intro path", () => {
	const h = fixture();
	h.mark.dataset.hhSourceMark = "gray";
	assert.equal(isSourceCardMark(h.mark), false); assert.equal(h.open(), null);
	h.mark.dataset.hhSourceMark = "gold"; h.context._status.dragged = true;
	assert.equal(h.open(), null); assert.equal(h.calls.intro, 0); assert.equal(h.calls.pause, 0);
});
