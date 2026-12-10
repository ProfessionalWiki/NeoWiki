import { RightsBasedSubjectPermissionHints } from '@/persistence/RightsBasedSubjectPermissionHints.ts';
import { CurrentPageSubjectPermissionHints } from '@/persistence/CurrentPageSubjectPermissionHints.ts';
import { SubjectPermissionHints } from '@/application/SubjectPermissionHints.ts';
import { RightsFetcher, UserObjectBasedRightsFetcher } from '@/persistence/UserObjectBasedRightsFetcher.ts';
import { TextType } from '@/domain/propertyTypes/Text.ts';
import TextDisplay from '@/components/Value/TextDisplay.vue';
import { UrlType } from '@/domain/propertyTypes/Url.ts';
import UrlDisplay from '@/components/Value/UrlDisplay.vue';
import { NumberType } from '@/domain/propertyTypes/Number.ts';
import NumberDisplay from '@/components/Value/NumberDisplay.vue';
import { SelectType } from '@/domain/propertyTypes/Select.ts';
import SelectDisplay from '@/components/Value/SelectDisplay.vue';
import { RelationType } from '@/domain/propertyTypes/Relation.ts';
import { DateTimeType } from '@/domain/propertyTypes/DateTime.ts';
import { DateType } from '@/domain/propertyTypes/Date.ts';
import { BooleanType } from '@/domain/propertyTypes/Boolean.ts';
import BooleanDisplay from '@/components/Value/BooleanDisplay.vue';
import { MonolingualTextType } from '@/domain/propertyTypes/MonolingualText.ts';
import MonolingualTextDisplay from '@/components/Value/MonolingualTextDisplay.vue';
import MonolingualTextInput from '@/components/Value/MonolingualTextInput.vue';
import { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry.ts';
import { ViewTypeRegistry } from '@/ViewTypeRegistry.ts';
import Infobox from '@/components/Views/Infobox.vue';
import RelationDisplay from '@/components/Value/RelationDisplay.vue';
import DateTimeDisplay from '@/components/Value/DateTimeDisplay.vue';
import DateTimeInput from '@/components/Value/DateTimeInput.vue';
import DateDisplay from '@/components/Value/DateDisplay.vue';
import DateInput from '@/components/Value/DateInput.vue';
import BooleanInput from '@/components/Value/BooleanInput.vue';
import { HttpClient } from '@/infrastructure/HttpClient/HttpClient';
import { ProductionHttpClient } from '@/infrastructure/HttpClient/ProductionHttpClient';
import { RestSchemaRepository } from '@/persistence/RestSchemaRepository.ts';
import { SchemaRepository } from '@/application/SchemaRepository.ts';
import { RestEditNoticeRepository } from '@/persistence/RestEditNoticeRepository.ts';
import { EditNoticeRepository } from '@/application/EditNoticeRepository.ts';
import { LayoutRepository } from '@/application/LayoutRepository.ts';
import { RestLayoutRepository } from '@/persistence/RestLayoutRepository.ts';
import { LayoutSerializer } from '@/persistence/LayoutSerializer.ts';
import { LayoutDeserializer } from '@/persistence/LayoutDeserializer.ts';
import { LayoutPermissionHints } from '@/application/LayoutPermissionHints.ts';
import { RightsBasedLayoutPermissionHints } from '@/persistence/RightsBasedLayoutPermissionHints.ts';
import { MappingPermissionHints } from '@/application/MappingPermissionHints.ts';
import { RightsBasedMappingPermissionHints } from '@/persistence/RightsBasedMappingPermissionHints.ts';
import { CsrfSendingHttpClient } from '@/infrastructure/HttpClient/CsrfSendingHttpClient.ts';
import { SchemaSerializer } from '@/persistence/SchemaSerializer.ts';
import { SchemaDeserializer } from '@/persistence/SchemaDeserializer.ts';
import { RightsBasedSchemaPermissionHints } from '@/persistence/RightsBasedSchemaPermissionHints.ts';
import { SchemaPermissionHints } from '@/application/SchemaPermissionHints.ts';
import { SubjectRepository } from '@/domain/SubjectRepository.ts';
import { isSeverity, type Severity } from '@/domain/Severity.ts';
import { RestSubjectRepository } from '@/persistence/RestSubjectRepository.ts';
import { SubjectLabelSearch } from '@/domain/SubjectLabelSearch.ts';
import { EdtfHumanizer } from '@/domain/EdtfHumanizer.ts';
import { RestEdtfHumanizer } from '@/persistence/RestEdtfHumanizer.ts';
import type { LuaViewPreviewer } from '@/application/LuaViewPreviewer.ts';
import type { LuaViewModuleSearch } from '@/application/LuaViewModuleSearch.ts';
import { RestLuaViewModuleSearch } from '@/persistence/RestLuaViewModuleSearch.ts';
import { RestLuaViewPreviewer } from '@/persistence/RestLuaViewPreviewer.ts';
import { EdtfReadings } from '@/presentation/EdtfReadings.ts';
import { userLanguageTag } from '@/presentation/languages.ts';
import type { PageTitleSearch } from '@/domain/PageTitleSearch.ts';
import { RestSubjectLabelSearch } from '@/persistence/RestSubjectLabelSearch.ts';
import type { SubjectSummaryLookup } from '@/application/SubjectSummaryLookup.ts';
import { RestSubjectSummaryLookup } from '@/persistence/RestSubjectSummaryLookup.ts';
import type { SubjectCountLookup } from '@/application/SubjectCountLookup.ts';
import { RestSubjectCountLookup } from '@/persistence/RestSubjectCountLookup.ts';
import { RestPageTitleSearch } from '@/persistence/RestPageTitleSearch.ts';
import TextInput from '@/components/Value/TextInput.vue';
import UrlInput from '@/components/Value/UrlInput.vue';
import NumberInput from '@/components/Value/NumberInput.vue';
import SelectInput from '@/components/Value/SelectInput.vue';
import RelationInput from '@/components/Value/RelationInput.vue';
import { MediaWikiPageSaver } from '@/persistence/MediaWikiPageSaver.ts';
import { SubjectDeserializer } from '@/persistence/SubjectDeserializer.ts';
import { Neo } from '@/Neo.ts';
import {
	iconCalendarClock,
	iconCheckBox,
	iconChecklist,
	iconConversionPath,
	iconEvent,
	iconExtensionOff,
	iconLink,
	iconMatchCase,
	iconNumbers,
	iconTranslate,
} from '@/assets/MaterialSymbols.ts';
import UnregisteredTypeValueDisplay from '@/components/Value/UnregisteredTypeValueDisplay.vue';
import UnregisteredTypeValueInput from '@/components/Value/UnregisteredTypeValueInput.vue';
import UnregisteredTypeAttributesEditor from '@/components/SchemaEditor/Property/UnregisteredTypeAttributesEditor.vue';
import TextAttributesEditor from '@/components/SchemaEditor/Property/TextAttributesEditor.vue';
import MonolingualTextAttributesEditor from '@/components/SchemaEditor/Property/MonolingualTextAttributesEditor.vue';
import NumberAttributesEditor from '@/components/SchemaEditor/Property/NumberAttributesEditor.vue';
import NumberDisplayAttributesEditor from '@/components/DisplayAttributes/NumberDisplayAttributesEditor.vue';
import SelectAttributesEditor from '@/components/SchemaEditor/Property/SelectAttributesEditor.vue';
import UrlAttributesEditor from '@/components/SchemaEditor/Property/UrlAttributesEditor.vue';
import RelationAttributesEditor from '@/components/SchemaEditor/Property/RelationAttributesEditor.vue';
import DateTimeAttributesEditor from '@/components/SchemaEditor/Property/DateTimeAttributesEditor.vue';
import DateAttributesEditor from '@/components/SchemaEditor/Property/DateAttributesEditor.vue';
import BooleanAttributesEditor from '@/components/SchemaEditor/Property/BooleanAttributesEditor.vue';
import { PropertyTypeRegistry } from '@/domain/PropertyType.ts';
import { StoreStateLoader } from '@/persistence/StoreStateLoader.ts';
import { createPinia } from 'pinia';
import type { Pinia } from 'pinia';

export class NeoWikiExtension {
	private static instance: NeoWikiExtension;

	public static getInstance(): NeoWikiExtension {
		NeoWikiExtension.instance ??= new NeoWikiExtension();
		return NeoWikiExtension.instance;
	}

	private rightsFetcher: RightsFetcher|undefined;

	private typeSpecificComponentRegistry: TypeSpecificComponentRegistry | undefined;

	public getTypeSpecificComponentRegistry(): TypeSpecificComponentRegistry {
		this.typeSpecificComponentRegistry ??= this.newTypeSpecificComponentRegistry();
		return this.typeSpecificComponentRegistry;
	}

	private newTypeSpecificComponentRegistry(): TypeSpecificComponentRegistry {
		const registry = new TypeSpecificComponentRegistry();

		registry.registerType( TextType.typeName, {
			valueDisplayComponent: TextDisplay,
			valueEditor: TextInput,
			attributesEditor: TextAttributesEditor,
			label: 'neowiki-property-type-text',
			icon: iconMatchCase,
		} );

		registry.registerType( UrlType.typeName, {
			valueDisplayComponent: UrlDisplay,
			valueEditor: UrlInput,
			attributesEditor: UrlAttributesEditor,
			label: 'neowiki-property-type-url',
			icon: iconLink,
		} );

		registry.registerType( NumberType.typeName, {
			valueDisplayComponent: NumberDisplay,
			valueEditor: NumberInput,
			attributesEditor: NumberAttributesEditor,
			displayAttributesEditor: NumberDisplayAttributesEditor,
			label: 'neowiki-property-type-number',
			icon: iconNumbers,
		} );

		registry.registerType( SelectType.typeName, {
			valueDisplayComponent: SelectDisplay,
			valueEditor: SelectInput,
			attributesEditor: SelectAttributesEditor,
			label: 'neowiki-property-type-select',
			icon: iconChecklist,
		} );

		registry.registerType( RelationType.typeName, {
			valueDisplayComponent: RelationDisplay,
			valueEditor: RelationInput,
			attributesEditor: RelationAttributesEditor,
			label: 'neowiki-property-type-relation',
			icon: iconConversionPath,
		} );

		registry.registerType( DateTimeType.typeName, {
			valueDisplayComponent: DateTimeDisplay,
			valueEditor: DateTimeInput,
			attributesEditor: DateTimeAttributesEditor,
			label: 'neowiki-property-type-datetime',
			icon: iconCalendarClock,
		} );

		registry.registerType( DateType.typeName, {
			valueDisplayComponent: DateDisplay,
			valueEditor: DateInput,
			attributesEditor: DateAttributesEditor,
			label: 'neowiki-property-type-date',
			icon: iconEvent,
		} );

		registry.registerType( MonolingualTextType.typeName, {
			valueDisplayComponent: MonolingualTextDisplay,
			valueEditor: MonolingualTextInput,
			attributesEditor: MonolingualTextAttributesEditor,
			label: 'neowiki-property-type-monolingualtext',
			icon: iconTranslate,
		} );

		registry.registerType( BooleanType.typeName, {
			valueDisplayComponent: BooleanDisplay,
			valueEditor: BooleanInput,
			attributesEditor: BooleanAttributesEditor,
			label: 'neowiki-property-type-boolean',
			icon: iconCheckBox,
		} );

		// Render any property type that is not registered (e.g. owned by a disabled
		// or failed extension) with read-only placeholders instead of throwing.
		registry.setUnregisteredTypeFallback( {
			valueDisplayComponent: UnregisteredTypeValueDisplay,
			valueEditor: UnregisteredTypeValueInput,
			attributesEditor: UnregisteredTypeAttributesEditor,
			label: 'neowiki-property-type-unregistered',
			icon: iconExtensionOff,
		} );

		return registry;
	}

	private viewTypeRegistry: ViewTypeRegistry | undefined;

	public getViewTypeRegistry(): ViewTypeRegistry {
		this.viewTypeRegistry ??= this.newViewTypeRegistry();
		return this.viewTypeRegistry;
	}

	private newViewTypeRegistry(): ViewTypeRegistry {
		const registry = new ViewTypeRegistry();
		registry.registerType( 'infobox', Infobox );
		return registry;
	}

	private pinia: Pinia | undefined;

	public getPinia(): Pinia {
		this.pinia ??= createPinia();
		return this.pinia;
	}

	public getMediaWiki(): typeof mw {
		return window.mw;
	}

	public newSubjectPermissionHints(): SubjectPermissionHints {
		const globalRightsHints = new RightsBasedSubjectPermissionHints(
			this.getUserObjectBasedRightsFetcher(),
		);

		const config = this.getMediaWiki()?.config;
		const canEditPageSubjects = config?.get( 'wgNeoWikiCanEditPageSubjects' );
		const currentPageId = Number( config?.get( 'wgArticleId' ) );

		// A decision arrives only from a page that holds Subjects, so Schema pages, Layout pages and
		// special pages have none and keep the wiki-global rights. So does a title with no page
		// behind it, whose id is 0 and whose decision therefore describes no page at all.
		if ( typeof canEditPageSubjects === 'boolean' && currentPageId > 0 ) {
			return new CurrentPageSubjectPermissionHints(
				currentPageId,
				canEditPageSubjects,
				globalRightsHints,
			);
		}

		return globalRightsHints;
	}

	public getUserObjectBasedRightsFetcher(): RightsFetcher {
		if ( this.rightsFetcher === undefined ) {
			this.rightsFetcher = new UserObjectBasedRightsFetcher();
		}
		return this.rightsFetcher;
	}

	public getSchemaRepository(): SchemaRepository {
		return new RestSchemaRepository(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
			new SchemaSerializer(),
			new SchemaDeserializer(),
			new MediaWikiPageSaver( this.getMediaWiki() ),
		);
	}

	public getEditNoticeRepository(): EditNoticeRepository {
		return new RestEditNoticeRepository(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public getLayoutRepository(): LayoutRepository {
		return new RestLayoutRepository(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
			new LayoutSerializer(),
			new LayoutDeserializer(),
			new MediaWikiPageSaver( this.getMediaWiki() ),
		);
	}

	public getLuaViewModuleSearch(): LuaViewModuleSearch {
		return new RestLuaViewModuleSearch(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public getLuaViewPreviewer(): LuaViewPreviewer {
		return new RestLuaViewPreviewer(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public newLayoutPermissionHints(): LayoutPermissionHints {
		return new RightsBasedLayoutPermissionHints(
			this.getUserObjectBasedRightsFetcher(),
		);
	}

	public newMappingPermissionHints(): MappingPermissionHints {
		return new RightsBasedMappingPermissionHints(
			this.getUserObjectBasedRightsFetcher(),
		);
	}

	public newHttpClient(): HttpClient {
		return new CsrfSendingHttpClient(
			new ProductionHttpClient(),
		);
	}

	public newSchemaPermissionHints(): SchemaPermissionHints {
		return new RightsBasedSchemaPermissionHints(
			this.getUserObjectBasedRightsFetcher(),
		);
	}

	public getSubjectLabelSearch(): SubjectLabelSearch {
		return new RestSubjectLabelSearch(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public getSubjectSummaryLookup(): SubjectSummaryLookup {
		return new RestSubjectSummaryLookup(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public getSubjectCountLookup(): SubjectCountLookup {
		return new RestSubjectCountLookup(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	private edtfReadings: EdtfReadings | undefined;

	public getEdtfReadings(): EdtfReadings {
		this.edtfReadings ??= new EdtfReadings( this.getEdtfHumanizer(), userLanguageTag() );
		return this.edtfReadings;
	}

	private getEdtfHumanizer(): EdtfHumanizer {
		return new RestEdtfHumanizer(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public getPageTitleSearch(): PageTitleSearch {
		return new RestPageTitleSearch(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
		);
	}

	public getSubjectRepository(): SubjectRepository {
		return this.newSubjectRepository( this.getRevisionId() );
	}

	private newSubjectRepository( revisionId: number | undefined ): SubjectRepository {
		return new RestSubjectRepository(
			this.getMediaWiki().util.wikiScript( 'rest' ),
			this.newHttpClient(),
			this.getSubjectDeserializer(),
			new SchemaDeserializer(),
			revisionId,
		);
	}

	private getRevisionId(): number | undefined {
		const current = mw.config.get( 'wgRevisionId' );
		const latest = mw.config.get( 'wgCurRevisionId' );
		// wgRevisionId is 0 on action pages and other non-revision contexts; treat as "latest".
		if ( !current || current === latest ) {
			return undefined;
		}
		return current;
	}

	public getSubjectDeserializer(): SubjectDeserializer {
		return this.getNeo().getSubjectDeserializer();
	}

	private getNeo(): Neo {
		return Neo.getInstance();
	}

	public getValidationDebounceMs(): number {
		const value = mw.config.get( 'wgNeoWikiValidationDebounceMs' );
		return typeof value === 'number' ? value : 300;
	}

	/** Whether the wiki rejects writes that introduce new error-severity violations (`$wgNeoWikiEnforceValidation`). */
	public isValidationEnforced(): boolean {
		return mw.config.get( 'wgNeoWikiEnforceValidation' ) === true;
	}

	/** The severity new Constraints start at in the Schema editor (`$wgNeoWikiInitialConstraintSeverity`). */
	public getInitialConstraintSeverity(): Severity {
		const severity = mw.config.get( 'wgNeoWikiInitialConstraintSeverity' );
		return isSeverity( severity ) ? severity : 'warning';
	}

	public getPropertyTypeRegistry(): PropertyTypeRegistry {
		return this.getNeo().getPropertyTypeRegistry();
	}

	public getStoreStateLoader(): StoreStateLoader {
		return new StoreStateLoader(
			this.getSubjectRepository(),
			this.getSchemaRepository(),
			this.getLayoutRepository(),
		);
	}

	/**
	 * As getStoreStateLoader(), but reading the Subjects as they are now whatever revision the page shows: for an
	 * editor, which edits the current revision.
	 */
	public getLatestStoreStateLoader(): StoreStateLoader {
		return new StoreStateLoader(
			this.newSubjectRepository( undefined ),
			this.getSchemaRepository(),
			this.getLayoutRepository(),
		);
	}

}
