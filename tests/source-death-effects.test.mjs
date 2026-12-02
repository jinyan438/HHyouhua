import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { spine } from '../src/libs/spine4-core.js';
import { decodeKillCombo, KillComboRenderer } from '../src/effects/killCombo.js';
import { createSourceDeathEffects, deathAssets, deathPlacement } from '../src/effects/sourceDeathEffects.js';

const root = new URL('../assets/death-effects/', import.meta.url), read = name => fs.readFileSync(new URL(name, root));
const flush = () => new Promise(resolve => setImmediate(resolve));
function model(kind) {
	const asset = deathAssets[kind], name = asset.name, image = read(`${name}/${name}.png`);
	return decodeKillCombo(spine, asset, read(`${name}/${name}.atlas.txt`).toString(), read(`${name}/${name}.skel`), {
		[name + '.png']: { width: image.readUInt32BE(16), height: image.readUInt32BE(20) },
	});
}

test('native death assets retain hashes, 30 fps tracks, ash normal/additive slots and the scratch disappearance', () => {
	for (const file of JSON.parse(read('sources.json')).files) assert.equal(createHash('sha256').update(read(file.file)).digest('hex'), file.sha256, file.file);
	const ash = model('ash'), scratch = model('scratch');
	assert.equal(ash.animation.duration, 1); assert.ok(Math.abs(scratch.animation.duration - .9) < 1e-6);
	assert.deepEqual(ash.data.slots.map(slot => slot.blendMode), [spine.BlendMode.Normal, spine.BlendMode.Additive]);
	assert.equal(ash.animation.timelines[0].attachmentNames.at(-1), null); assert.equal(scratch.animation.timelines[0].attachmentNames.at(-1), null);
	let draws = 0;
	const gl = new Proxy({ createShader: () => ({}), createProgram: () => ({}), createBuffer: () => ({}), createTexture: () => ({}), getShaderParameter: () => true, getProgramParameter: () => true,
		getAttribLocation: () => 0, getUniformLocation: () => ({}), bufferData(_target, vertices) { assert.ok(vertices.every(Number.isFinite)); }, drawArrays() { draws++; },
	}, { get: (o, k) => k in o ? o[k] : /^[A-Z_0-9]+$/.test(k) ? k : () => {} });
	const renderer = new KillComboRenderer({ getContext: () => gl, getBoundingClientRect: () => ({ width: 1280, height: 720 }) });
	for (const m of [ash, scratch]) { renderer.upload(m); for (let t = 0; t < m.animation.duration; t += 1 / 60) renderer.draw(m, t, { x: 300, y: 300, scale: .8 }); renderer.release(m); }
	assert.ok(draws > 150);
	assert.deepEqual(deathPlacement({ left: 10, top: 20 }, { left: 100, top: 200, width: 87, height: 116 }, true), { x: 137.5, y: 220, scale: .5 });
	assert.equal(deathPlacement({}, { width: 0, height: 232 }), null);
});

function harness({ defer = false, fail = false } = {}) {
	let time = 0, id = 0, release;
	const gate = defer ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
	const frames = new Map(), timers = new Map(), listeners = {}, drawn = [];
	class Element {
		constructor(rect = { left: 0, top: 0, width: 1280, height: 720 }) {
			this.rect = rect; this.children = []; this.style = {}; this.isConnected = true;
			const classes = new Set(['dead']); this.classList = { contains: name => classes.has(name), remove: name => classes.delete(name), add: name => classes.add(name) };
		}
		setAttribute() {} addEventListener() {}
		appendChild(child) { child.remove(); this.children.push(child); child.parentNode = this; }
		remove() { if (this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1); this.parentNode = null; }
		getBoundingClientRect() { return this.rect; }
	}
	const parent = new Element(), player = new Element({ left: 100, top: 200, width: 174, height: 232 }), other = new Element({ left: 500, top: 200, width: 87, height: 116 });
	const document = { body: parent, hidden: false, createElement: () => new Element(), addEventListener(name, fn) { listeners[name] = fn; } };
	const lib = { config: { animation: true }, arenaReady: [], onover: [] }, game = { hhRescueFlow: { hasScratch: target => target === player } };
	const filename = url => url.slice(url.indexOf('assets/death-effects/') + 'assets/death-effects/'.length);
	const manager = createSourceDeathEffects({ lib, game, ui: { window: parent } }, {
		document, now: () => time, loadSpine: async () => { await gate; return spine; },
		readText: async url => { if (fail) throw Error('fixture'); return read(filename(url)).toString(); }, readBinary: async url => read(filename(url)),
		loadImage: async url => { const b = read(filename(url)); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) }; },
		createRenderer: () => ({ upload() {}, draw(model, elapsed, placement) { drawn.push({ model, elapsed, placement }); } }),
		requestFrame(fn) { frames.set(++id, fn); return id; }, cancelFrame: key => frames.delete(key),
		setTimer(fn, ms) { timers.set(++id, { due: time + ms, fn }); return id; }, clearTimer: key => timers.delete(key),
	});
	function advance(ms) { time += ms; for (const [key, timer] of [...timers]) if (timer.due <= time) { timers.delete(key); timer.fn(); } for (const [key, fn] of [...frames]) { frames.delete(key); fn(time); } }
	return { manager, player, other, lib, game, document, parent, listeners, frames, timers, drawn, advance, release };
}

test('one native timeline per victim; direct death omits scratch, overlapping victims follow size and position', async () => {
	const h = harness(); h.manager.play(h.player); h.manager.play(h.player); h.manager.play(h.other); await flush(); h.advance(200);
	assert.equal(h.manager.diagnostics.active, 2); assert.equal(h.drawn.length, 3);
	assert.notEqual(h.drawn[0].model.skeleton, h.drawn[2].model.skeleton); assert.equal(h.drawn[1].model.animation.name, 'play2');
	assert.deepEqual(h.drawn[1].placement, { x: 195, y: 280, scale: 1, clear: false });
	h.player.rect = { left: 300, top: 300, width: 87, height: 116 }; h.advance(400);
	assert.deepEqual(h.drawn.at(-2).placement, { x: 347.5, y: 340, scale: .5, clear: false });
	const finished = h.manager.waitForFinish(); h.advance(301); assert.equal(h.drawn.at(-2).model.metadata.name, 'FX_duiju_WJdie');
	h.advance(99); await finished; assert.equal(h.manager.diagnostics.active, 0); assert.equal(h.frames.size + h.timers.size, 0); assert.equal(h.parent.children.length, 0);
});

test('revival, removal, hidden page and animation switch cancel playback and release result waiters', async () => {
	for (const reason of ['revive', 'remove', 'hidden', 'disabled']) {
		const h = harness(); h.manager.play(h.player); await flush(); h.advance(100);
		const finished = h.manager.waitForFinish();
		if (reason === 'revive') h.player.classList.remove('dead');
		if (reason === 'remove') h.player.isConnected = false;
		if (reason === 'hidden') { h.document.hidden = true; h.listeners.visibilitychange(); }
		if (reason === 'disabled') h.lib.config.animation = false;
		h.advance(16); await finished; assert.equal(h.manager.diagnostics.active, 0); assert.equal(h.frames.size + h.timers.size, 0);
	}
});

test('game over lets the last death finish; failed or late loaders release without restarting after cancellation', async () => {
	const h = harness(); h.manager.play(h.player); await flush(); h.advance(300); h.lib.onover[0]();
	assert.equal(h.manager.diagnostics.active, 1); h.advance(700); await flush(); assert.equal(h.manager.diagnostics.active, 0);
	const late = harness({ defer: true }); late.manager.play(late.player); const waiting = late.manager.waitForFinish(); late.advance(1500); await waiting;
	late.release(); await flush(); assert.equal(late.manager.diagnostics.active, 0); assert.equal(late.frames.size, 0); assert.equal(late.parent.children.length, 0);
	const cancelled = harness({ defer: true }); cancelled.manager.play(cancelled.player); cancelled.manager.stop(); cancelled.release(); await flush(); assert.equal(cancelled.manager.diagnostics.active, 0);
	const broken = harness({ fail: true }), warn = console.warn; console.warn = () => {};
	try { broken.manager.play(broken.player); const done = broken.manager.waitForFinish(); await done; assert.equal(broken.timers.size, 0); }
	finally { console.warn = warn; }
	const off = harness(); off.lib.config.animation = false; assert.equal(off.manager.play(off.player), false); assert.equal(off.manager.waitForFinish(), null);
});

test('actual engine death and replay route keep records/broadcast once and replace the legacy death effect', () => {
	const calls = [], badge = { classList: { add() {} }, style: {} }, player = { node: { gainSkill: {}, dieidentity: badge }, stopDynamic() { calls.push('dynamic'); } };
	const game = { addVideo: kind => calls.push(kind), broadcast: () => calls.push('broadcast') };
	const context = vm.createContext({ game, lib: { config: { die_move: 'off' }, assetURL: '/' }, ui: {}, Image: class {},
		window: { decadeUIPath: '/', decadeUI: { config: { newDecadeStyle: 'on' }, getPlayerIdentity: () => 'fan' } },
		setupSourceDeathEffects: () => ({ play(target) { assert.equal(target, player); calls.push('native'); } }),
		setTimeout() { throw Error('legacy death timer must not run'); },
	});
	const source = fs.readFileSync(new URL('../src/overrides/player/animations.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
	vm.runInContext(source, context); player.$dieAfter = context.playerDieAfter;
	const nativeSource = fs.readFileSync(new URL('../../../noname/library/element/player.js', import.meta.url), 'utf8');
	const ast = ts.createSourceFile('player.js', nativeSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
	const klass = ast.statements.find(node => ts.isClassDeclaration(node) && node.name?.text === 'Player');
	const die = klass.members.find(node => node.name?.getText(ast) === '$die');
	vm.runInContext('globalThis.nativeDie = ({' + die.getText(ast) + '}).$die', context);
	context.nativeDie.call(player); assert.deepEqual(calls, ['die', 'broadcast', 'dynamic', 'native']); assert.match(badge.style.backgroundImage, /decade\/dead_fan.png/);
});
