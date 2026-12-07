import { createGeneralBadgeNode, getSkillWindowChrome } from "./sourceSkillWindowCore.js";

export function createCardAssignmentPlan(cards, targets) {
	const pool = [...new Set(cards)], recipients = [...new Set(targets)];
	const pairs = [];
	let pending = null;
	return {
		cards: pool, targets: recipients, pairs,
		get pending() { return pending; },
		get count() { return Math.min(pool.length, recipients.length); },
		get complete() { return !pending && pairs.length === this.count && this.count > 0; },
		select(card) {
			if (!pool.includes(card)) return false;
			const index = pairs.findIndex(pair => pair.card === card);
			if (index >= 0) pairs.splice(index, 1);
			pending = pending === card ? null : card;
			return true;
		},
		assign(target) {
			if (!pending || !recipients.includes(target) || target.isIn?.() === false) return false;
			const previous = pairs.findIndex(pair => pair.target === target);
			if (previous >= 0) pairs.splice(previous, 1);
			pairs.push({ card: pending, target });
			pending = null;
			return true;
		},
		result() {
			return this.complete ? { bool: true, links: pairs.map(pair => pair.card), targets: pairs.map(pair => pair.target) } : { bool: false };
		},
	};
}

export function validateCardAssignments(result, cards, targets) {
	const count = Math.min(cards.length, targets.length);
	return Boolean(result?.bool && count > 0 && result.links?.length === count && result.targets?.length === count
		&& new Set(result.links).size === count && new Set(result.targets).size === count
		&& result.links.every(card => cards.includes(card)) && result.targets.every(target => targets.includes(target) && target.isIn?.() !== false));
}

export function setupBatchCardAssignments(context) {
	const { lib, game, ui } = context;
	if (game.hhBatchCardAssignments) return game.hhBatchCardAssignments;
	lib.hooks.checkEnd.unshift((event, check) => {
		if (!event.hhBatchCardAssignments) return;
		check.auto = check.autoConfirm = check.auto_confirm = false;
		event.hhAssignmentView?.render();
	});
	const controller = { choose: (player, options) => chooseAssignments(player, options, context) };
	game.hhBatchCardAssignments = controller;
	return controller;
}

async function chooseAssignments(player, { cards, targets, title, score = () => 1 }, { lib, game, ui, get }) {
	const eligible = targets.filter(target => target.isIn?.() !== false);
	const plan = createCardAssignmentPlan(cards, eligible);
	if (!plan.count) return { bool: false };
	let choice;
	const badges = new WeakMap();
	const view = {
		render() {
			const dialog = choice.dialog;
			if (!dialog?.buttons) return;
			for (const button of dialog.buttons) {
				const target = plan.pairs.find(pair => pair.card === button.link)?.target;
				const previous = badges.get(button);
				if (previous?.target === target) continue;
				previous?.node.remove();
				badges.delete(button);
				button.classList.toggle("hh-batch-assigned", Boolean(target));
				button.title = target ? "点击重新分配" : "";
				if (target) {
					const node = createGeneralBadgeNode(dialog.ownerDocument, target, { lib, get });
					node.classList.add("is-card-claimer");
					button.appendChild(node);
					badges.set(button, { target, node });
				}
			}
			const text = plan.complete ? `已分配 ${plan.pairs.length}/${plan.count}，点击确定` : `选择一张牌和一名角色（${plan.pairs.length}/${plan.count}）`;
			dialog.dataset.hhWindowDesc = text;
			const chrome = getSkillWindowChrome(dialog);
			if (chrome && chrome.descEl.textContent !== text) {
				chrome.descEl.textContent = text;
				chrome.descEl.style.display = "";
			}
		},
		refresh() {
			game.uncheck();
			const button = choice.dialog?.buttons?.find(button => button.link === plan.pending);
			if (button) { ui.selected.buttons.push(button); button.classList.add("selected"); }
			this.render();
			game.check();
		},
	};
	const params = {
		createDialog: [title, cards], forced: true, canHidden: false, noAutoSelect: true,
		selectButton: [0, 1], selectTarget: () => plan.pending ? [0, 1] : [0, 0],
		filterButton: button => plan.cards.includes(button.link) && !plan.pairs.some(pair => pair.card === button.link),
		filterTarget: (card, actor, target) => Boolean(plan.pending && eligible.includes(target) && target.isIn?.() !== false),
		filterOk: () => plan.complete,
		hhBatchCardAssignments: true, hhAssignmentView: view,
		custom: {
			replace: {
				button(button) { if (plan.select(button.link)) view.refresh(); },
				target(target) { if (plan.assign(target)) view.refresh(); },
			},
			add: { confirm(bool) {
				if (bool && plan.complete) {
					Object.assign(choice.result, plan.result());
					choice.result.buttons = choice.result.links.map(card => choice.dialog.buttons.find(button => button.link === card));
				}
			} },
		},
		processAI() {
			const ai = createCardAssignmentPlan(cards, eligible), available = eligible.slice();
			for (const card of cards.slice(0, ai.count)) {
				available.sort((a, b) => score(card, b) - score(card, a));
				ai.select(card); ai.assign(available.shift());
			}
			return ai.result();
		},
	};
	choice = player.chooseButtonTarget(params);
	choice.hhAssignmentPlan = plan;
	const result = await choice.forResult();
	return validateCardAssignments(result, cards, eligible) ? result : { bool: false };
}
