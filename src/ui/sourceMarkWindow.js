// CheckSeatCardWindow (xRs): a read-only tEs/Z2i window with one Close button.
import { computeSkillWindowMetrics, mountSkillWindowChrome, unmountSkillWindowChrome, scaleCardNode, stripHtml } from "./sourceSkillWindowCore.js";
import { createSourceMarkCards } from "./sourceMarkCards.js";

const activeViews = new WeakMap();

export function isSourceCardMark(mark) {
	return Boolean(mark?.classList?.contains("mark") && mark.dataset?.hhSourceMark === "gold");
}

export function closeSourceMarkWindow(arena) {
	activeViews.get(arena)?.close();
}

export function openSourceMarkWindow(mark, input, { lib, game, ui, get, _status }) {
	if (!isSourceCardMark(mark) || !ui.arena || _status.dragged) return null;
	const dialog = get.nodeintro(mark, false, input);
	if (!dialog?.content) return null;
	let fallback = createSourceMarkCards(mark, dialog, { game, ui, get });
	closeSourceMarkWindow(ui.arena);
	const replacesNativePopup = typeof _status.removePop === "function";
	_status.removePop?.();
	const doc = dialog.ownerDocument, view = doc.defaultView;
	const previousFocus = doc.activeElement, previousDialog = ui.dialog, wasPaused = Boolean(_status.paused2) && !replacesNativePopup;
	const caption = Array.from(dialog.content.children).find(node => node.classList.contains("caption") && !node.querySelector(".text"));
	const title = stripHtml(caption?.textContent || mark.text?.dataset?.hhSourceMarkLabel || get.translation(mark.skill));
	caption?.classList.add("hh-mark-view-title-source");
	dialog.classList.add("hh-skill2025-mark-view");
	const chrome = mountSkillWindowChrome(dialog, { ui, _status, title, needHideWindow: false });
	const notes = doc.createElement("div");
	notes.className = "hh-mark-view-notes";
	chrome.stage.appendChild(notes);
	const button = doc.createElement("button");
	button.type = "button";
	button.className = "hh-mark-view-close";
	button.textContent = "关闭";
	button.setAttribute("aria-label", "关闭");
	dialog.setAttribute("role", "dialog");
	dialog.setAttribute("aria-label", title);
	dialog.appendChild(button);
	const layer = doc.createElement("div");
	layer.className = "hh-mark-view-layer";
	const nativeClose = dialog.close;
	let closed = false, observer, resize;
	const layout = () => {
		if (closed) return;
		// An asynchronous native intro may supply its own cards after the fallback row.
		if (fallback && Array.from(dialog.content.querySelectorAll('.button.card, .button.character')).some(card => !fallback.contains(card))) {
			fallback.remove(); fallback = null;
		}
		const width = ui.arena.clientWidth || view.innerWidth, height = ui.arena.clientHeight || view.innerHeight;
		const metrics = computeSkillWindowMetrics(width, height, { winStyle: 2, designContentWidth: 540 });
		const unit = metrics.unit;
		for (const [name, value] of Object.entries({
			"unit": String(unit), "top": `${metrics.panelTop}px`, "height": `${metrics.panelHeight}px`,
			"bg-top": `${metrics.bgTop}px`, "bg-height": `${metrics.bgHeight}px`, "title-top": `${metrics.titleTop}px`,
		})) dialog.style.setProperty(`--hh-sw-${name}`, value);
		dialog.dataset.winStyle = "2";
		const cards = Array.from(dialog.content.querySelectorAll(".button.card, .button.character"));
		const cardWidth = 126 * unit, gap = cards.length > 1 ? Math.max(-cardWidth, Math.min(38 * unit, (width - cards.length * cardWidth - 24 * unit) / (cards.length - 1))) : 38 * unit;
		const start = (width - cards.length * cardWidth - Math.max(0, cards.length - 1) * gap) / 2;
		for (const child of Array.from(dialog.content.children)) {
			if (child === caption || child.classList.contains("placeholder")) continue;
			if (cards.some(card => child === card || child.contains(card))) {
				if (!cards.includes(child)) child.classList.add("hh-mark-view-card-host");
			} else notes.appendChild(child);
		}
		cards.forEach((card, i) => {
			card.classList.add("noclick");
			card.classList.remove("selected", "selectable", "glow2");
			scaleCardNode(card, unit);
			Object.assign(card.style, { position: "absolute", left: `${Math.round(start + i * (cardWidth + gap))}px`, top: `${Math.round(180 * unit)}px`, margin: "0px" });
		});
		notes.style.top = `${Math.round((cards.length ? 370 : 180) * unit)}px`;
		notes.style.maxHeight = `${Math.round((cards.length ? 65 : 240) * unit)}px`;
		if (!cards.length && !notes.textContent.trim() && !notes.children.length) notes.textContent = "暂无卡牌";
		else if (cards.length && !notes.children.length) notes.textContent = "";
	};
	const removePop = node => {
		if (node === mark) return false;
		close();
		return true;
	};
	const onKey = event => {
		if (event.key !== "Escape") return;
		event.preventDefault(); event.stopPropagation(); close();
	};
	const close = () => {
		if (closed) return;
		closed = true;
		observer?.disconnect(); resize?.disconnect();
		view.removeEventListener("resize", layout);
		doc.removeEventListener("keydown", onKey, true);
		layer.remove();
		if (_status.removePop === removePop) delete _status.removePop;
		if (activeViews.get(ui.arena)?.dialog === dialog) activeViews.delete(ui.arena);
		unmountSkillWindowChrome(dialog);
		nativeClose?.call(dialog);
		dialog.remove();
		if (ui.dialog === dialog) ui.dialog = previousDialog;
		dialog._onclose?.();
		if (!wasPaused && !ui.arena.classList.contains("menupaused") && !dialog.noresume) game.resume2();
		if (previousFocus?.isConnected) previousFocus.focus();
		_status.clicked = false;
	};
	dialog.close = close;
	dialog._close = close;
	const stop = event => { event.stopPropagation(); _status.clicked = false; };
	const clickClose = event => { event.preventDefault(); stop(event); close(); };
	button.addEventListener("click", clickClose);
	button.addEventListener("touchend", clickClose);
	for (const type of ["mousedown", "touchstart"]) button.addEventListener(type, stop, { passive: true });
	// Viewing a card must not reach the game's arena/window selection handlers.
	dialog.addEventListener("click", stop);
	dialog.addEventListener("touchend", event => { event.preventDefault(); stop(event); }, { passive: false });
	layer.addEventListener("click", clickClose);
	layer.addEventListener("touchend", clickClose);
	doc.addEventListener("keydown", onKey, true);
	ui.arena.appendChild(layer);
	activeViews.set(ui.arena, { dialog, close });
	_status.removePop = removePop;
	_status.clicked = true;
	if (!wasPaused) game.pause2();
	dialog.open();
	layout();
	observer = new view.MutationObserver(layout);
	observer.observe(dialog.content, { childList: true, subtree: true, characterData: true });
	resize = view.ResizeObserver ? new view.ResizeObserver(layout) : null;
	resize?.observe(ui.arena);
	view.addEventListener("resize", layout);
	button.focus();
	return dialog;
}
