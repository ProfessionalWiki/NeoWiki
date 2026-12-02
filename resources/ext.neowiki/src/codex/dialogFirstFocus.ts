/**
 * Codex: a dialog focuses its first focusable element one or two ticks after it opens, depending on its version, and
 *   cannot be told to focus another.
 * Remove when: the Codex of the oldest MediaWiki NeoWiki supports lets a dialog name the element to focus first; not
 *   yet in Codex 2.8.0.
 *
 * Calls `focus` a task after a dialog opens, once Codex has placed its own focus, so that the focus `focus` gives
 * stays. Focusing sooner would also have Codex take that element for the one to return the focus to on close.
 * Returns what cancels the call.
 */
export function focusOnceDialogOpens( focus: () => void ): () => void {
	const timer = setTimeout( focus );

	return () => clearTimeout( timer );
}
