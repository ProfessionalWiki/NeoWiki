import type { Layout } from '@/domain/Layout.ts';
import type { SubjectId } from '@/domain/SubjectId.ts';

export interface RenderedLuaView {
	html: string;
	modules: string[];
	moduleStyles: string[];
}

/**
 * Renders a View of a Layout of the `lua` View Type as edited, before it is saved: only the wiki runs its module.
 */
export interface LuaViewPreviewer {
	preview( layout: Layout, subjectId: SubjectId ): Promise<RenderedLuaView>;
}
