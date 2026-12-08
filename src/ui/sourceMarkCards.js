// Native private mark intros often return a count instead of card nodes.
// Reconstruct that row from the actual area, keeping unknown cards face down.
export function createSourceMarkCards(mark, dialog, { game, ui, get }) {
	if (dialog.content.querySelector('.button.card, .button.character') || !dialog.content.querySelector('.text')?.textContent.trim()) return null;
	const player = mark.parentNode?.parentNode, skill = mark.skill;
	if (!player || !skill) return null;
	let cards = player.getExpansions?.(skill) || [];
	if (!cards.length) {
		const storage = player.storage?.[skill];
		if (get.itemtype(storage) === 'cards') cards = storage;
	}
	if (!cards.length) return null;
	const host = dialog.ownerDocument.createElement('div');
	host.className = 'buttons hh-mark-view-fallback';
	for (const card of cards) {
		const known = game.me && (player.isUnderControl?.(true) || card.isKnownBy?.(game.me));
		// Do not copy a hidden card: the placeholder must not carry its link, suit or name.
		const node = known ? ui.create.button(card, 'card', undefined, true) : ui.create.card(undefined, undefined, true);
		node.classList.add('button', 'noclick');
		if (!known) {
			node.classList.add('infohidden', 'hh-original-card');
			node.setAttribute('aria-label', '未知牌');
		}
		host.appendChild(node);
	}
	dialog.content.appendChild(host);
	return host;
}
