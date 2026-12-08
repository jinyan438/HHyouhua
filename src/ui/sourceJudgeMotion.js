// Classic identity client: VUt / GMt / AMt / xvi / _ns / oCs / Rns in sanguosha2/work/main.js.
import { VCARD_BAR_NAMES } from "./sourceSkillWindowCore.js";

export const nativeStackMotion = Object.freeze({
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
	stackScale: 0.87,
	stackCenterOffsetY: 15,
});

export const nativeJudgeMotion = Object.freeze({
	seatWidth: 174,
	seatHeight: 232,
	cardWidth: 126,
	cardHeight: 174,
	popScale: 1.1,
	popOffsetRatio: 0.05,
	popMs: 200,
	selfPopMs: 267,
	shrinkMs: 367,
	rise: 15,
	selfRise: 30,
	endScale: 0.1,
	watchdogMs: 1200,
	phasePopMs: 200,
	phaseHoldMs: 1000,
	pandingFadeDelayMs: 1500,
	pandingFadeMs: 300,
	queueSlideMs: 300,
	blcdIconYAdjust: 7,
	lbssIconYAdjust: 0,
	iconBaseSize: 68,
});

export const ORIGINAL_JUDGE_ICONS = Object.freeze({
	lebu: Object.freeze({
		self: "Decide_LeBuSiShu_S_new.png",
		other: "DecideLeBuSiShu_new.png",
		spine: "FX_LBSS_icon",
		yAdjust: nativeJudgeMotion.lbssIconYAdjust,
	}),
	bingliang: Object.freeze({
		self: "Decide_BingLiangCunDuan_S_new.png",
		other: "DecideBingLiangCunDuan_new.png",
		spine: "FX_BLCD_icon",
		yAdjust: nativeJudgeMotion.blcdIconYAdjust,
	}),
	shandian: Object.freeze({
		self: "Decide_ShanDian_S_new.png",
		other: "DecideShanDian_new.png",
		spine: null,
		yAdjust: 0,
	}),
});

const VCARD_BAR_ALIASES = Object.freeze({
	zhibi: "zhijizhibi",
	shuiyanqijunx: "shuiyanqijun",
	shuiyanqijuny: "shuiyanqijun",
	dz_mantianguohai: "mantianguohai",
	zj_lianjunshengyan: "lianjunshenyan",
	lianjunshengyan: "lianjunshenyan",
	khquanjiu: "quanjiu",
	khquanjiux: "quanjiu",
	caochuan: "caochuan",
});

export const sineOut = t => Math.sin((t * Math.PI) / 2);

export function judgePoseTransform(pose) {
	return `translate(${pose.x}px,${pose.y}px) scale(${pose.scale})`;
}

/**
 * Compute Stage 1 (pop & rise) and Stage 2 timing for a delayed trick flying into a judge slot.
 * Mirrors 2026 sgsGame onCreateCardMotion / showACardMotion, anchored at originRect or the central stack.
 */
export function judgeEntryPlan(originRect, arenaRect, cardWidth, cardHeight, self = false) {
	const n = nativeJudgeMotion;
	const defaultScale = Math.min((n.cardWidth * nativeStackMotion.stackScale) / cardWidth, (n.cardHeight * nativeStackMotion.stackScale) / cardHeight);
	let initial;
	if (originRect?.width > 0 && originRect?.height > 0) {
		const rawScale = originRect.width / cardWidth;
		if (rawScale >= 0.45 && rawScale <= 1.25) {
			initial = { x: originRect.left, y: originRect.top, scale: rawScale };
		} else {
			initial = {
				x: originRect.left + (originRect.width - cardWidth * defaultScale) / 2,
				y: originRect.top + (originRect.height - cardHeight * defaultScale) / 2,
				scale: defaultScale,
			};
		}
	} else {
		const areaW = arenaRect?.width > 0 ? arenaRect.width : 1280;
		const areaH = arenaRect?.height > 0 ? arenaRect.height : 720;
		initial = {
			x: (areaW - cardWidth * defaultScale) / 2,
			y: (areaH - cardHeight * defaultScale) / 2 - n.rise * defaultScale,
			scale: defaultScale,
		};
	}
	const motionUnit = (cardWidth * initial.scale) / n.cardWidth;
	const rise = (self ? n.selfRise : n.rise) * motionUnit;
	return {
		initial,
		popup: {
			x: initial.x - cardWidth * initial.scale * n.popOffsetRatio,
			y: initial.y - cardHeight * initial.scale * n.popOffsetRatio - rise,
			scale: initial.scale * n.popScale,
		},
		popMs: self ? n.selfPopMs : n.popMs,
		shrinkMs: n.shrinkMs,
		endScale: initial.scale * n.endScale,
	};
}

/**
 * Compute Stage 2 destination pose so the shrinking card lands centered at the judge mark.
 */
export function judgeArrivalPose(markRect, cardWidth, cardHeight, endScale) {
	const centerX = markRect.left + markRect.width / 2;
	const centerY = markRect.top + markRect.height / 2;
	return {
		x: centerX - (cardWidth * endScale) / 2,
		y: centerY - (cardHeight * endScale) / 2,
		scale: endScale,
	};
}

export function judgeMotionFrames(from, to, useSineOut = false) {
	const steps = useSineOut ? 30 : 1;
	return Array.from({ length: steps + 1 }, (_, index) => {
		const offset = index / steps;
		const t = useSineOut ? sineOut(offset) : offset;
		return {
			offset,
			transform: judgePoseTransform({
				x: from.x + (to.x - from.x) * t,
				y: from.y + (to.y - from.y) * t,
				scale: from.scale + (to.scale - from.scale) * t,
			}),
		};
	});
}

/**
 * Compute AMt.ShowEffectJudgeCard 200ms linear pop-out frames from judge mark (scale 0) to endPose
 * using the card's native centered transform-origin.
 */
export function judgePhasePopFrames(startRect, endPose, cardWidth = nativeJudgeMotion.cardWidth, cardHeight = nativeJudgeMotion.cardHeight) {
	const startPose = {
		x: startRect.left + startRect.width / 2 - cardWidth / 2,
		y: startRect.top + startRect.height / 2 - cardHeight / 2,
		scale: 0,
	};
	return [
		{ offset: 0, transform: judgePoseTransform(startPose) },
		{ offset: 1, transform: judgePoseTransform(endPose) },
	];
}

export function resolveOriginalJudgeIcon(cardName, isSelf = false) {
	const entry = ORIGINAL_JUDGE_ICONS[cardName];
	if (!entry) return null;
	return {
		icon: isSelf ? entry.self : entry.other,
		spine: entry.spine,
		yAdjust: entry.yAdjust,
	};
}

export function resolveVCardBarFile(cardName, nature) {
	if (!cardName) return null;
	const raw = String(cardName);
	if (raw === "sha" && nature) {
		const first = Array.isArray(nature) ? nature[0] : String(nature).split(/[|,+ ]/)[0];
		if (["fire", "thunder", "ice"].includes(first)) return `sha_${first}.png`;
	}
	const key = VCARD_BAR_ALIASES[raw] || raw;
	if (VCARD_BAR_NAMES.has(key)) return `${key}.png`;
	return null;
}
