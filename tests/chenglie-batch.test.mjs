import assert from "node:assert/strict";
import test from "node:test";
import { createCardAssignmentPlan, validateCardAssignments } from "../src/ui/batchCardAssignments.js";
import { setupChenglieBatch, getChenglieExchange, getChenglieAiMove } from "../src/features/chenglieBatch.js";

test("two successive exchanges keep every card and settle both pairs rather than only the last", () => {
	const [a, b, x, y, z] = Array.from({ length: 5 }, (_, id) => ({ id }));
	const original = [[a, b], [x, y, z]];
	assert.deepEqual(getChenglieExchange(...original, [[x, y], [a, b, z]]), { give: [x, y], take: [a, b], shown: [x, y] });
	assert.deepEqual(getChenglieExchange(...original, [[a, y], [x, b, z]]), { give: [y], take: [b], shown: [a, y] });
	assert.equal(getChenglieExchange(...original, [[x, y], [a, a, z]]), null);
	assert.equal(getChenglieExchange(...original, [[x], [a, b, y, z]]), null);
	assert.equal(getChenglieExchange(...original, [null, null]), null);
});

test("one assignment plan retains the first pair while adding the second, and permits editing before final confirmation", () => {
	const cards = [{ name: "sha" }, { name: "shan" }], targets = [{ name: "甲" }, { name: "乙" }];
	const plan = createCardAssignmentPlan(cards, targets);
	plan.select(cards[0]); plan.assign(targets[0]);
	assert.equal(plan.complete, false);
	assert.deepEqual(plan.pairs, [{ card: cards[0], target: targets[0] }]);
	plan.select(cards[1]); plan.assign(targets[1]);
	assert.equal(plan.complete, true);
	assert.deepEqual(plan.result(), { bool: true, links: cards, targets });
	plan.select(cards[0]);
	assert.equal(plan.complete, false);
	plan.assign(targets[1]);
	assert.equal(plan.pairs.length, 1, "reassigning a recipient frees their earlier card");
	plan.select(cards[1]); plan.assign(targets[0]);
	assert.equal(plan.complete, true);
	assert.deepEqual(plan.result().targets, [targets[1], targets[0]]);
});

test("incomplete, duplicate, foreign and dead-recipient allocations cannot settle", () => {
	const cards = [{}, {}], targets = [{}, {}];
	const plan = createCardAssignmentPlan(cards, targets);
	assert.equal(plan.select({}), false);
	assert.equal(plan.assign(targets[0]), false);
	assert.equal(validateCardAssignments({ bool: true, links: [cards[0]], targets: [targets[0]] }, cards, targets), false);
	assert.equal(validateCardAssignments({ bool: true, links: cards, targets: [targets[0], targets[0]] }, cards, targets), false);
	assert.equal(validateCardAssignments({ bool: true, links: [cards[0], {}], targets }, cards, targets), false);
	targets[1].isIn = () => false;
	assert.equal(validateCardAssignments({ bool: true, links: cards, targets }, cards, targets), false);
});

test("AI may exchange multiple beneficial cards while preserving row sizes and card identities", () => {
	const shown = [{ value: 9 }, { value: 8 }], hand = [{ value: 1 }, { value: 2 }, { value: 10 }];
	const moved = getChenglieAiMove([["展示", shown], ["手牌", hand]], { value: card => card.value });
	assert.equal(getChenglieExchange(shown, hand, moved).give.length, 2);
	assert.deepEqual(moved[0].map(card => card.value), [1, 2]);
	assert.deepEqual(shown.map(card => card.value), [9, 8]);
});

function fixture({ cancel = false, noSwap = false, online = false } = {}) {
	const shown = [{ name: "sha", id: "a" }, { name: "shan", id: "b" }];
	const hand = [{ name: "tao", id: "x" }, { name: "jiu", id: "y" }, { name: "sha", id: "z" }];
	const received = [], losses = [], gains = [], questions = [], tags = [], originalCalls = [];
	const targets = ["甲", "乙"].map(name => ({ name, storage: {}, isIn: () => true,
		addToExpansion(card) { received.push({ target: name, card }); return { gaintag: { add: tag => tags.push(tag) } }; } }));
	const game = { online, log() {}, broadcastAll() {}, hhBatchCardAssignments: { async choose(player, options) {
		questions.push(options);
		assert.equal(received.length, 0, "nothing is allocated before batch confirmation");
		return { bool: true, links: options.cards.slice().reverse(), targets };
	} } };
	let move;
	const player = {
		getCards: () => hand.slice(),
		showCards() { return { set() { return Promise.resolve(); } }; },
		chooseToMove(prompt) {
			move = { prompt, set(key, value) { this[key] = value; return this; }, async forResult() {
				const moved = noSwap ? [shown.slice(), hand.slice()] : [[hand[0], hand[1]], [shown[0], shown[1], hand[2]]];
				assert.equal(this.filterMove({ link: shown[0] }, { link: hand[0] }, [shown, hand]), true);
				assert.equal(this.filterMove({ link: shown[1] }, { link: hand[1] }, [[hand[0], shown[1]], [shown[0], hand[1], hand[2]]]), true);
				assert.equal(this.filterMove({ link: shown[0] }, 1, moved), false);
				assert.equal(this.filterOk(moved), true);
				return cancel ? { bool: false } : { bool: true, moved };
			} };
			return move;
		},
		$throw() {}, line() {}, $give() {}, addTempSkill() {}, isUnderControl: () => false,
		async lose(cards) { losses.push(cards); }, async gain(cards) { gains.push(cards); },
	};
	game.me = player;
	const lib = { skill: { olchenglie: { content: (...args) => originalCalls.push(args) } }, arenaReady: [] };
	const context = { lib, game, ui: { ordering: {} }, _status: {}, get: { cards: () => shown, translation: () => "马承" } };
	const controller = setupChenglieBatch(context);
	const event = { name: "olchenglie", targets: [targets[1]] };
	const allTargets = [targets[0]];
	Object.defineProperty(allTargets, "addArray", { value(items) { for (const item of items) if (!this.includes(item)) this.push(item); } });
	const trigger = { targets: allTargets, card: {} };
	return { shown, hand, received, losses, gains, questions, tags, originalCalls, lib, controller,
		run: () => lib.skill.olchenglie.content(event, trigger, player) };
}

test("skill settlement exchanges both pairs and applies both card-recipient mappings after one allocation choice", async () => {
	const h = fixture();
	await h.run();
	assert.deepEqual(h.losses, [[h.hand[0], h.hand[1]]]);
	assert.deepEqual(h.gains, [h.shown]);
	assert.equal(h.questions.length, 1);
	assert.deepEqual(h.received, [{ target: "甲", card: h.hand[1] }, { target: "乙", card: h.hand[0] }]);
	assert.deepEqual(h.tags, ["olchenglie", "olchenglie"]);
	assert.equal(h.controller.installed, true);
	assert.equal(h.controller.install(), false);
});

test("confirming without an exchange still allocates all shown cards; cancelling moves nothing", async () => {
	const unchanged = fixture({ noSwap: true }); await unchanged.run();
	assert.deepEqual(unchanged.losses, []); assert.deepEqual(unchanged.gains, []);
	assert.equal(unchanged.received.length, 2);
	const cancelled = fixture({ cancel: true }); await cancelled.run();
	assert.deepEqual(cancelled.losses, []); assert.deepEqual(cancelled.questions, []); assert.deepEqual(cancelled.received, []);
});

test("network games retain their synchronized native skill implementation", async () => {
	const h = fixture({ online: true }); await h.run();
	assert.equal(h.originalCalls.length, 1); assert.deepEqual(h.losses, []);
});

test("the batch adapter also installs when the character pack loads after extension startup", () => {
	const lib = { skill: {}, arenaReady: [] };
	const game = { hhBatchCardAssignments: { choose() {} } };
	const controller = setupChenglieBatch({ lib, game, ui: {}, get: {}, _status: {} });
	assert.equal(controller.installed, false);
	const native = () => {};
	lib.skill.olchenglie = { content: native };
	lib.arenaReady[0]();
	assert.equal(controller.installed, true);
	assert.notEqual(lib.skill.olchenglie.content, native);
});
