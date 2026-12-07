import { setupBatchCardAssignments } from "../ui/batchCardAssignments.js";
import { suspendSourceRevealCards, closeSourceRevealSession } from "../ui/sourceReveal.js";

export function getChenglieExchange(shown, hand, moved) {
	if (!Array.isArray(moved) || moved.length !== 2 || !moved.every(Array.isArray) || moved[0].length !== shown.length || moved[1].length !== hand.length) return null;
	const all = [...shown, ...hand], planned = moved.flat();
	if (new Set(planned).size !== all.length || planned.some(card => !all.includes(card))) return null;
	const give = hand.filter(card => !moved[1].includes(card));
	const take = shown.filter(card => !moved[0].includes(card));
	return give.length === take.length ? { give, take, shown: moved[0].slice() } : null;
}

export function getChenglieAiMove(list, get) {
	const shown = list[0][1].slice(), hand = list[1][1].slice();
	// Evaluate the best revealed cards against the least valuable hand cards.
	const best = shown.slice().sort((a, b) => get.value(b) - get.value(a));
	const worst = hand.slice().sort((a, b) => get.value(a) - get.value(b));
	for (let i = 0; i < Math.min(best.length, worst.length); i++) {
		if (get.value(best[i]) <= get.value(worst[i])) continue;
		const a = shown.indexOf(best[i]), b = hand.indexOf(worst[i]);
		[shown[a], hand[b]] = [hand[b], shown[a]];
	}
	return [shown, hand];
}

export function setupChenglieBatch(context) {
	const { lib, game, ui, get, _status } = context;
	if (game.hhChenglieBatch) return game.hhChenglieBatch;
	const assignments = setupBatchCardAssignments(context);
	const patched = new WeakSet();
	const install = () => {
		const skill = lib.skill.olchenglie;
		if (!skill || patched.has(skill)) return false;
		if (!_status.connectMode && !game.online && typeof lib.translate?.olchenglie_info === "string") {
			lib.translate.olchenglie_info = lib.translate.olchenglie_info.replace("一张手牌与其中一张牌交换", "任意张手牌与其中等量的牌交换");
		}
		const original = skill.content;
		skill.content = async function (event, trigger, player) {
			if (_status.connectMode || game.online) return original.call(this, event, trigger, player);
			trigger.targets.addArray(event.targets);
			const targets = trigger.targets;
			const shown = get.cards(targets.length, true), hand = player.getCards("h");
			await player.showCards(shown, get.translation(player) + "发动了【骋烈】", true).set("clearArena", false);
			const move = player.chooseToMove("骋烈：交换展示牌与手牌，可连续交换多张");
			move.set("list", [["展示", shown, "olchenglie"], ["手牌", hand]]);
			move.set("filterMove", (from, to) => typeof to !== "number");
			move.set("filterOk", moved => Boolean(getChenglieExchange(shown, hand, moved)));
			move.set("processAI", list => getChenglieAiMove(list, get));
			const result = await move.forResult();
			// Native close has already cleaned up; its fading shell must not cover
			// the next phase's cards while waiting for the removal animation.
			move.dialog?.remove();
			if (!result.bool) return;
			const exchange = getChenglieExchange(shown, hand, result.moved);
			if (!exchange) return;
			if (exchange.give.length) {
				player.$throw(exchange.give.length, 1000);
				await player.lose(exchange.give, ui.ordering);
				await player.gain(exchange.take, "draw");
				game.log(player, "交换了", exchange.give.length, "张牌");
			}
			game.broadcastAll(ui.clear);
			const revealVisibility = suspendSourceRevealCards(ui.arena, shown);
			try {
				const allocation = await assignments.choose(player, {
					cards: exchange.shown, targets, title: "骋烈：为每张牌选择一名角色，全部配好后确定",
					score(card, target) {
						if (get.color(card) !== "red") return 1;
						const effect = get.effect(target, trigger.card, player, target), attitude = get.attitude(player, target);
						if (effect >= 0 && attitude < 0) return -1;
						return effect < 0 && attitude < 0 && target.hasCard(card => ["shan", "caochuan"].includes(get.name(card)), "hs") ? 10 : 1;
					},
				});
				if (!allocation.bool) return;
				for (let i = 0; i < allocation.links.length; i++) {
					const target = allocation.targets[i], card = allocation.links[i];
					if (!target.isIn()) continue;
					player.line(target);
					const next = target.addToExpansion(card);
					next.gaintag.add(event.name);
					player.addTempSkill("olchenglie_effect", "phaseUseAfter");
					trigger.card.storage ??= {};
					trigger.card.storage.olchenglie = player;
					target.storage.olchenglie_viewer = player;
					player.$give(player === game.me || player.isUnderControl() ? card : 1, target, false);
					await next;
				}
			} finally {
				closeSourceRevealSession(ui.arena, event);
				revealVisibility?.dispose();
			}
		};
		patched.add(skill);
		return true;
	};
	(lib.arenaReady ||= []).push(install);
	const controller = { install, get installed() { return patched.has(lib.skill.olchenglie); } };
	game.hhChenglieBatch = controller;
	install();
	return controller;
}
