import assert from 'node:assert/strict';
import test from 'node:test';
import { domFixture } from './helpers/catalog-dom.mjs';
import { createSourceMarkCards } from '../src/ui/sourceMarkCards.js';

function fixture({ known = [false, false, false], controlled = false, storage = false } = {}) {
	const { document: doc } = domFixture();
	const dialog = doc.createElement('div'); dialog.content = doc.createElement('div'); dialog.appendChild(dialog.content);
	const text = doc.createElement('div'); text.className = 'text'; text.textContent = '共有三张牌'; dialog.content.appendChild(text);
	const viewer = {}, cards = known.map((visible, i) => ({ name: 'secret-' + i, isKnownBy(player) { assert.equal(player, viewer); return visible; } }));
	const owner = doc.createElement('div'); owner.storage = storage ? { repo: cards } : {};
	owner.getExpansions = key => { assert.equal(key, 'repo'); return storage ? [] : cards; };
	owner.isUnderControl = () => controlled;
	const marks = doc.createElement('div'), mark = doc.createElement('div'); owner.appendChild(marks); marks.appendChild(mark); mark.skill = 'repo';
	const calls = { copied: [], backs: 0 };
	const context = { game: { me: viewer }, get: { itemtype: value => value === cards ? 'cards' : undefined }, ui: { create: {
		button(card, type, parent, noclick) { assert.equal(type, 'card'); assert.equal(noclick, true); calls.copied.push(card); const node = doc.createElement('div'); node.className = 'card button'; node.link = card; node.name = card.name; return node; },
		card() { calls.backs++; const node = doc.createElement('div'); node.className = 'card'; return node; },
	} } };
	return { doc, dialog, mark, cards, context, calls, create: () => createSourceMarkCards(mark, dialog, context) };
}

test('three count-only Pojun cards render as three backs, without copying hidden card identities', () => {
	const h = fixture(), row = h.create();
	assert.equal(row.children.length, 3); assert.equal(h.calls.backs, 3); assert.deepEqual(h.calls.copied, []);
	for (const node of row.children) {
		assert.equal(node.classList.contains('infohidden'), true); assert.equal(node.classList.contains('noclick'), true);
		assert.equal(node.classList.contains('hh-original-card'), true);
		assert.equal(node.link, undefined); assert.equal(node.name, undefined); assert.equal(node.getAttribute('aria-label'), '未知牌');
	}
	assert.equal(h.dialog.content.querySelector('.text').textContent, '共有三张牌');
});

test('known cards keep their face and position while unknown cards use independent backs', () => {
	const h = fixture({ known: [true, false, true] }), row = h.create();
	assert.equal(row.children.length, 3); assert.equal(h.calls.backs, 1);
	assert.deepEqual(h.calls.copied, [h.cards[0], h.cards[2]]);
	assert.equal(row.children[0].link, h.cards[0]); assert.equal(row.children[1].link, undefined); assert.equal(row.children[2].link, h.cards[2]);
	assert.equal(h.cards.length, 3);
});

test('the controlling player can see all stored card faces, including legacy storage arrays', () => {
	const h = fixture({ controlled: true, storage: true }), row = h.create();
	assert.equal(row.children.length, 3); assert.equal(h.calls.backs, 0); assert.deepEqual(h.calls.copied, h.cards);
});

test('native cards and not-yet-populated asynchronous intros do not receive duplicate rows', () => {
	const h = fixture();
	const card = h.doc.createElement('div'); card.className = 'button card'; h.dialog.content.appendChild(card);
	assert.equal(h.create(), null); assert.equal(h.calls.backs, 0);
	card.remove(); h.dialog.content.querySelector('.text').remove();
	assert.equal(h.create(), null); assert.equal(h.calls.backs, 0);
});
