import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { domFixture } from './helpers/catalog-dom.mjs';

function fixture(parentClass = 'dui-marks') {
	const { document } = domFixture(), parent = document.createElement('div'), mark = document.createElement('div');
	parent.className = parentClass; mark.className = 'card mark'; parent.appendChild(mark);
	const status = {}, longpressOwner = {}, calls = [];
	const ui = { click: {
		touchpop() { calls.push('touchpop'); },
		longpresscancel() { assert.equal(this, longpressOwner); delete status.longpressing; calls.push('cancel-longpress'); },
		intro(input) { assert.equal(this, mark); assert.ok(Number.isFinite(input.clientX)); calls.push('intro'); },
	} };
	const filename = new URL('../src/overrides/ui/click.js', import.meta.url);
	assert.ok(fs.statSync(filename).size < 10485760);
	const click = vm.runInNewContext(fs.readFileSync(filename, 'utf8').replace(/^import .*;\r?$/gm, '')
		.replace(/export function /g, 'function ') + '; uiClickCard', { lib: {}, game: {}, ui, _status: status, MouseEvent: class {} });
	const input = { type: 'touchend', preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
	return { status, calls, input, tap() { click.call(mark, input); }, longpressOwner };
}

test('a mark tap cancels its compatibility click and pending player long press before opening details', () => {
	for (const parent of ['dui-marks', 'marks']) {
		const h = fixture(parent); h.status.longpressing = h.longpressOwner;
		h.tap();
		assert.equal(h.input.defaultPrevented, true); assert.equal(h.input.stopped, true);
		assert.deepEqual(h.calls, ['cancel-longpress', 'touchpop', 'intro']);
		assert.equal(h.status.longpressing, undefined); assert.equal(h.status.clicked, false);
	}
});

test('dragged or already handled gestures do not open marks or cancel their native event', () => {
	for (const flag of ['dragged', 'clicked']) {
		const h = fixture(); h.status[flag] = true; h.tap();
		assert.deepEqual(h.calls, []); assert.equal(h.input.defaultPrevented, undefined);
	}
});
