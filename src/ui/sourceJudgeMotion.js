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
	popScale: 1.2,
	popOffsetRatio: 0.1,
	popMs: 200,
	selfPopMs: 267,
	shrinkMs: 1000,
	rise: 15,
	selfRise: 30,
	endScale: 0.1,
	watchdogMs: 1500,
	phasePopMs: 200,
	phaseHoldMs: 1000,
	pandingFadeDelayMs: 1500,
	pandingFadeMs: 300,
	queueSlideMs: 300,
	blcdIconYAdjust: 7,
	lbssIconYAdjust: 0,
	iconBaseSize: 36,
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
 * Mirrors GMt.onCreateCardMotion & VUt defaults, anchored either at the origin rect or target seat center.
 */
export function judgeEntryPlan(originRect, targetSeatRect, cardWidth, cardHeight, self = false) {
	const n = nativeJudgeMotion;
	const seat = targetSeatRect || originRect;
	const unit = Math.min((seat?.width || n.seatWidth) / n.seatWidth, (seat?.height || n.seatHeight) / n.seatHeight);
	const defaultScale = Math.min((n.cardWidth * unit) / cardWidth, (n.cardHeight * unit) / cardHeight);
	const originScale = originRect?.width ? originRect.width / cardWidth : defaultScale;
	const initial = originRect?.width
		? { x: originRect.left, y: originRect.top, scale: originScale }
		: {
				x: (seat?.left || 0) + ((seat?.width || n.seatWidth) - cardWidth * defaultScale) / 2,
				y: (seat?.top || 0) + ((seat?.height || n.seatHeight) - cardHeight * defaultScale) / 2,
				scale: defaultScale,
			};
	const motionUnit = (cardWidth * initial.scale) / n.cardWidth;
	const rise = (self ? n.selfRise : n.rise) * motionUnit;
	return {
		initial,
		popup: {
			x: initial.x - n.cardWidth * n.popOffsetRatio * motionUnit,
			y: initial.y - (n.cardHeight * n.popOffsetRatio * motionUnit + rise),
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
 * Compute AMt.ShowEffectJudgeCard 200ms linear pop-out frames from judge mark (scale 0) to endPose.
 */
export function judgePhasePopFrames(startRect, endPose) {
	const startPose = {
		x: startRect.left + startRect.width / 2,
		y: startRect.top + startRect.height / 2,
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
