// Unified dispatcher and lifecycle setup for the 2025 SkillWindow popup family.
import {
	decorateSourceMoveDialog,
	closeSourceMoveDialog,
	setupSourceAiMovePreview,
} from "./sourceMoveDialog.js";
import {
	decorateSourcePlayerCardDialog,
	decorateSourceSwapCardDialog,
	closeSourceZoneDialog,
} from "./sourceZoneDialog.js";
import {
	decorateSourceGeneralDialog,
	closeSourceGeneralDialog,
} from "./sourceGeneralDialogs.js";
import { setupSourcePindianWindow } from "./sourcePindianWindow.js";

export function decorateSourceSkillWindow(dialog, event, context = {}) {
	if (!dialog || !dialog.classList) return false;
	if (decorateSourceMoveDialog(dialog, event, context)) return true;
	if (decorateSourcePlayerCardDialog(dialog, event, context)) return true;
	if (decorateSourceSwapCardDialog(dialog, event, context)) return true;
	if (decorateSourceGeneralDialog(dialog, event, context)) return true;
	return false;
}

export function closeSourceSkillWindow(dialog) {
	if (!dialog) return;
	closeSourceMoveDialog(dialog);
	closeSourceZoneDialog(dialog);
	closeSourceGeneralDialog(dialog);
}

export function setupSourceSkillWindows(context, environment = {}) {
	const aiMove = setupSourceAiMovePreview(context, environment);
	const pindian = setupSourcePindianWindow(context, environment);
	return { aiMove, pindian };
}
