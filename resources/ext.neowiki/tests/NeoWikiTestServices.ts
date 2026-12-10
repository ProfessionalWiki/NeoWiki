import { NeoWikiServices, Service } from '@/NeoWikiServices.ts';
import { NeoWikiExtension } from '@/NeoWikiExtension.ts';
import { InMemorySchemaRepository } from '@/application/SchemaRepository.ts';
import { InMemoryLayoutLookup } from '@/application/LayoutLookup.ts';
import { StubSubjectRepository } from '@/domain/SubjectRepository.ts';
import type { SubjectLabelSearch } from '@/domain/SubjectLabelSearch.ts';
import type { SubjectSummaryLookup } from '@/application/SubjectSummaryLookup.ts';
import type { LuaViewPreviewer } from '@/application/LuaViewPreviewer.ts';
import type { LuaViewModuleSearch } from '@/application/LuaViewModuleSearch.ts';
import type { SubjectCountLookup } from '@/application/SubjectCountLookup.ts';
import type { PageTitleSearch } from '@/domain/PageTitleSearch.ts';

export class NeoWikiTestServices extends NeoWikiServices {

	public static getServices(): Record<string, unknown> {
		const neoWiki = NeoWikiExtension.getInstance();

		return {
			[ Service.ComponentRegistry ]: neoWiki.getTypeSpecificComponentRegistry(),
			[ Service.SchemaPermissionHints ]: neoWiki.newSchemaPermissionHints(),
			[ Service.SubjectPermissionHints ]: neoWiki.newSubjectPermissionHints(),
			[ Service.PropertyTypeRegistry ]: neoWiki.getPropertyTypeRegistry(),
			[ Service.SchemaRepository ]: new InMemorySchemaRepository( [] ),
			[ Service.SubjectRepository ]: new StubSubjectRepository( [] ),
			[ Service.SubjectLabelSearch ]: { searchSubjectLabels: () => Promise.resolve( [] ) } as SubjectLabelSearch,
			[ Service.SubjectSummaryLookup ]: {
				getSubjectSummaries: () => Promise.resolve( { subjects: [], nextCursor: null } ),
				getRecentlyEditedSubjects: () => Promise.resolve( [] ),
			} as SubjectSummaryLookup,
			[ Service.SubjectCountLookup ]: {
				getSubjectCounts: () => Promise.resolve( new Map() ),
			} as SubjectCountLookup,
			[ Service.PageTitleSearch ]: { searchPageTitles: () => Promise.resolve( [] ) } as PageTitleSearch,
			[ Service.ViewTypeRegistry ]: neoWiki.getViewTypeRegistry(),
			[ Service.LayoutPermissionHints ]: neoWiki.newLayoutPermissionHints(),
			[ Service.LayoutRepository ]: new InMemoryLayoutLookup( [] ),
			[ Service.LuaViewPreviewer ]: {
				preview: () => Promise.resolve( { html: '', modules: [], moduleStyles: [] } ),
			} as LuaViewPreviewer,
			[ Service.LuaViewModuleSearch ]: { searchLuaViewModules: () => Promise.resolve( [] ) } as LuaViewModuleSearch,
			[ Service.MappingPermissionHints ]: neoWiki.newMappingPermissionHints(),
		};
	}

}
