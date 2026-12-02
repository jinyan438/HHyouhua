import { decodeKillCombo, KillComboRenderer, loadSpine4Runtime, readSpine4Asset, loadSpine4Image } from './killCombo.js';

export const deathAssets = {
	ash: { name: 'FX_duiju_WJdie', action: 'play' },
	scratch: { name: 'FX_duiju_WJdie_liefeng', action: 'play2' },
};

export function deathPlacement(area, player, scratch = false) {
	if (!(player?.width > 0 && player?.height > 0)) return null;
	const scale = Math.min(player.width / 174, player.height / 232);
	return { x: player.left - area.left + player.width / 2 + (scratch ? 8 * scale : 0),
		y: player.top - area.top + player.height / 2 - (scratch ? 36 * scale : 0), scale };
}

export function createSourceDeathEffects({ lib, game, ui }, environment = {}) {
	const env = {
		document: globalThis.document, loadSpine: loadSpine4Runtime,
		readText: url => readSpine4Asset(url, false), readBinary: url => readSpine4Asset(url, true), loadImage: loadSpine4Image,
		createRenderer: canvas => new KillComboRenderer(canvas), now: () => performance.now(),
		requestFrame: fn => requestAnimationFrame(fn), cancelFrame: id => cancelAnimationFrame(id),
		setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: id => clearTimeout(id), ...environment,
	};
	const path = `${lib.assetURL || ''}extension/HH优化/assets/death-effects/`;
	const cache = new Map(), pending = new Map(), active = new Map();
	let root, canvas, renderer, frame;
	const enabled = () => lib.config?.animation !== false && !env.document?.hidden;
	function initialize() {
		if (renderer) return renderer;
		root = env.document.createElement('div'); root.className = 'hh-source-death-effects'; root.setAttribute('aria-hidden', 'true');
		Object.assign(root.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '98', overflow: 'hidden' });
		canvas = env.document.createElement('canvas'); root.appendChild(canvas);
		Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
		canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); stop(); cache.clear(); renderer = null; });
		return renderer = env.createRenderer(canvas);
	}
	async function preload(kind) {
		if (cache.has(kind)) return cache.get(kind);
		if (pending.has(kind)) return pending.get(kind);
		const job = (async () => {
			const owner = initialize(), asset = deathAssets[kind], folder = path + asset.name + '/';
			const [spine, text, bytes, image] = await Promise.all([env.loadSpine(), env.readText(folder + asset.name + '.atlas.txt'),
				env.readBinary(folder + asset.name + '.skel'), env.loadImage(folder + asset.name + '.png')]);
			const model = decodeKillCombo(spine, asset, text, bytes, { [asset.name + '.png']: image });
			if (owner !== renderer) return null;
			owner.upload(model); cache.set(kind, model); return model;
		})();
		pending.set(kind, job);
		try { return await job; } finally { pending.delete(kind); }
	}
	function cancel(player) {
		const record = active.get(player); if (!record) return;
		active.delete(player); env.clearTimer(record.timer); record.resolve();
		if (!active.size) { env.cancelFrame(frame); frame = undefined; root?.remove(); }
	}
	function tick(time) {
		frame = undefined;
		let clear = true;
		for (const record of [...active.values()]) {
			if (!record.models) continue;
			const player = record.player, rect = player.getBoundingClientRect?.(), area = canvas.getBoundingClientRect();
			const elapsed = Math.max(0, (time - record.start) / 1000);
			if (!enabled() || player.isConnected === false || !player.classList?.contains('dead') || !deathPlacement(area, rect) || elapsed >= 1) { cancel(player); continue; }
			try {
				for (const [kind, model] of record.models) {
					if (elapsed >= model.animation.duration) continue;
					renderer.draw(model, elapsed, { ...deathPlacement(area, rect, kind === 'scratch'), clear }); clear = false;
				}
			} catch (error) { console.warn('[HH优化] 阵亡消逝动画绘制失败', error); cancel(player); }
		}
		if (clear) renderer?.gl?.clear(renderer.gl.COLOR_BUFFER_BIT);
		if ([...active.values()].some(record => record.models) && frame === undefined) frame = env.requestFrame(tick);
	}
	function play(player, { scratch = game.hhRescueFlow?.hasScratch?.(player) } = {}) {
		if (!enabled() || !player || player.isConnected === false) return false;
		if (active.has(player)) return true;
		const record = { player }; record.finished = new Promise(resolve => { record.resolve = resolve; }); active.set(player, record);
		// A missing resource cannot hold the result screen indefinitely.
		record.timer = env.setTimer(() => cancel(player), 1500);
		Promise.all(['ash', ...(scratch ? ['scratch'] : [])].map(async kind => [kind, await preload(kind)])).then(models => {
			if (active.get(player) !== record) return;
			if (!enabled() || player.isConnected === false || !player.classList?.contains('dead') || models.some(([, model]) => !model)) { cancel(player); return; }
			record.models = models.map(([kind, base]) => [kind, { ...base, skeleton: new base.spine.Skeleton(base.data) }]); record.start = env.now();
			env.clearTimer(record.timer); record.timer = env.setTimer(() => cancel(player), 1000);
			(ui.window || env.document.body).appendChild(root);
			if (frame === undefined) frame = env.requestFrame(tick);
		}).catch(error => { if (active.get(player) === record) cancel(player); console.warn('[HH优化] 原版阵亡消逝动画加载失败', error); });
		return true;
	}
	function stop() { for (const player of [...active.keys()]) cancel(player); root?.remove(); }
	const waitForFinish = () => active.size ? Promise.all([...active.values()].map(record => record.finished)) : null;
	// Finish the final victim before the result screen; leaving or hiding cancels immediately.
	lib.onover?.push(() => { const finished = waitForFinish(); if (finished) finished.then(stop); else stop(); });
	lib.arenaReady?.push(() => { for (const kind of Object.keys(deathAssets)) preload(kind).catch(() => {}); });
	env.document?.addEventListener?.('visibilitychange', () => { if (env.document.hidden) stop(); });
	return { play, preload, cancel, stop, waitForFinish,
		get diagnostics() { return { active: active.size, pending: pending.size, cached: cache.size }; },
	};
}

export function setupSourceDeathEffects(context) {
	return context.game.hhDeathEffects ||= createSourceDeathEffects(context);
}
