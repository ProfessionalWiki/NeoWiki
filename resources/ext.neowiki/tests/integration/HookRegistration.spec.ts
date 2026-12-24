import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { markRaw } from 'vue';
import { FrontendRegistrar } from '@/presentation/FrontendRegistrar';
import { TypeSpecificComponentRegistry } from '@/TypeSpecificComponentRegistry';
import { PropertyTypeRegistry } from '@/domain/PropertyType';
import { newFrontendRegistrar } from '../presentation/newFrontendRegistrar';
import type { PropertyTypeRegistration } from '@/domain/PropertyTypeRegistration';
import { ValueType, newStringValue } from '@/domain/Value';

// The UI starts in some of these tests, and mounts its apps with createMwApp, which only MediaWiki's Vue has.
vi.mock( 'vue', async ( importOriginal ) => {
	const vue = await importOriginal<typeof import( 'vue' )>();
	return { ...vue, createMwApp: vue.createApp };
} );

// Minimal mw.hook stub matching MediaWiki's replay-on-late-subscribe behavior.
// https://doc.wikimedia.org/mediawiki-core/master/js/mw.hook.html — .add() after .fire()
// invokes the handler immediately with the previously-fired arguments.
function setupMwHook(): void {
	const hooks: Record<string, { args: unknown[] | null; handlers: ( ( ...a: unknown[] ) => void )[] }> = {};
	( globalThis as any ).mw = {
		config: { get: ( _name: string, fallback: unknown = null ): unknown => fallback },
		log: { warn: vi.fn() },
		hook: ( name: string ) => {
			hooks[ name ] ??= { args: null, handlers: [] };
			const h = hooks[ name ];
			return {
				add: ( fn: ( ...a: unknown[] ) => void ): void => {
					h.handlers.push( fn );
					if ( h.args !== null ) {
						fn( ...h.args );
					}
				},
				fire: ( ...args: unknown[] ): void => {
					h.args = args;
					h.handlers.forEach( ( fn ) => fn( ...args ) );
				},
			};
		},
	};
}

function fakeRegistration( name: string ): PropertyTypeRegistration {
	const stub = markRaw( { render: (): null => null } );
	return {
		typeName: name,
		valueType: ValueType.String,
		displayAttributeNames: [],
		createPropertyDefinitionFromJson: ( base ) => base,
		getExampleValue: () => newStringValue( 'x' ),
		displayComponent: stub,
		inputComponent: stub,
		attributesEditor: stub,
		label: `label-${ name }`,
		icon: 'icon' as any,
	};
}

describe( 'neowiki.registration hook end-to-end', () => {
	beforeEach( () => setupMwHook() );

	it( 'lets a subscriber register a type visible via the component registry', () => {
		const componentRegistry = new TypeSpecificComponentRegistry();
		const typeRegistry = new PropertyTypeRegistry();
		const registrar = newFrontendRegistrar( { components: componentRegistry, propertyTypes: typeRegistry } );

		( globalThis as any ).mw.hook( 'neowiki.registration' ).add( ( r: FrontendRegistrar ) => {
			r.registerPropertyType( fakeRegistration( 'fake' ) );
		} );

		( globalThis as any ).mw.hook( 'neowiki.registration' ).fire( registrar );

		expect( typeRegistry.getTypeNames() ).toContain( 'fake' );
		expect( componentRegistry.getPropertyTypes() ).toContain( 'fake' );
	} );

	it( 'invokes handlers that subscribe AFTER fire via replay', () => {
		const typeRegistry = new PropertyTypeRegistry();
		const registrar = newFrontendRegistrar( { propertyTypes: typeRegistry } );

		( globalThis as any ).mw.hook( 'neowiki.registration' ).fire( registrar );
		( globalThis as any ).mw.hook( 'neowiki.registration' ).add( ( r: FrontendRegistrar ) => {
			r.registerPropertyType( fakeRegistration( 'late' ) );
		} );

		expect( typeRegistry.getTypeNames() ).toContain( 'late' );
	} );
} );

describe( 'ext.neowiki module load', () => {
	beforeEach( () => setupMwHook() );

	afterEach( () => {
		( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode = true;
	} );

	it( 'fires neowiki.registration with a registrar wired to the live extension registries', async () => {
		( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode = false;

		vi.resetModules();
		await import( '@/neowiki' );
		const { NeoWikiExtension } = await import( '@/NeoWikiExtension' );

		let receivedRegistrar: FrontendRegistrar | null = null;
		( globalThis as any ).mw.hook( 'neowiki.registration' ).add( ( r: FrontendRegistrar ) => {
			receivedRegistrar = r;
		} );

		receivedRegistrar!.registerPropertyType( fakeRegistration( 'boot-fake' ) );
		receivedRegistrar!.registerViewType( {
			typeName: 'boot-fake-view',
			component: markRaw( { render: (): null => null } ),
		} );
		const notice = { render: (): null => null };
		receivedRegistrar!.registerOverviewNotice( notice, true );
		const schemasNotice = { render: (): null => null };
		receivedRegistrar!.registerSchemasNotice( schemasNotice, false );
		const cardStatus = { render: (): null => null };
		receivedRegistrar!.registerOverviewCardStatus( 'Special:DataModel', cardStatus );

		const ext = NeoWikiExtension.getInstance();
		expect( ext.getPropertyTypeRegistry().getTypeNames() ).toContain( 'boot-fake' );
		expect( ext.getTypeSpecificComponentRegistry().getPropertyTypes() ).toContain( 'boot-fake' );
		expect( ext.getViewTypeRegistry().hasType( 'boot-fake-view' ) ).toBe( true );
		expect( ext.getOverviewNotices() ).toContainEqual( { component: notice, replacesNote: true } );
		expect( ext.getSchemasNotices() ).toContainEqual( { component: schemasNotice, replacesNote: false } );
		expect( ext.getOverviewCardStatuses() ).toContainEqual( { page: 'Special:DataModel', component: cardStatus } );
	} );

	it( 'fires neowiki.registration when the entry loads', async () => {
		( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode = false;
		const register = vi.fn();
		( globalThis as any ).mw.hook( 'neowiki.registration' ).add( register );

		vi.resetModules();
		await import( '@/public-api' );
		await flushPromises();

		expect( register ).toHaveBeenCalledTimes( 1 );
	} );

	async function loadNeoWikiAndLetItsUiStart(): Promise<void> {
		( window as unknown as { neoWikiTestMode?: boolean } ).neoWikiTestMode = false;

		vi.resetModules();
		await import( '@/neowiki' );
		await flushPromises();
	}

	it( 'does not warn about a Property Type registered as the hook fires', async () => {
		( globalThis as any ).mw.hook( 'neowiki.registration' ).add( ( r: FrontendRegistrar ) => {
			r.registerPropertyType( fakeRegistration( 'on-time' ) );
		} );

		await loadNeoWikiAndLetItsUiStart();

		expect( ( globalThis as any ).mw.log.warn ).not.toHaveBeenCalled();
	} );

	it( 'runs an initializer given before the UI starts once it starts', async () => {
		let loadModule!: () => void;
		( globalThis as any ).mw.config.get = ( name: string, fallback: unknown = null ): unknown =>
			name === 'wgNeoWikiFrontendModules' ? [ 'ext.slow' ] : fallback;
		( globalThis as any ).mw.loader = {
			using: (): Promise<void> => new Promise( ( resolve ) => {
				loadModule = resolve;
			} ),
		};
		const initialize = vi.fn();

		await loadNeoWikiAndLetItsUiStart();
		const { onUiStart } = await import( '@/neowiki' );
		onUiStart( initialize );
		await flushPromises();
		const calledBeforeTheModuleLoaded = initialize.mock.calls.length;
		loadModule();
		await flushPromises();

		expect( calledBeforeTheModuleLoaded ).toBe( 0 );
		expect( initialize ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'runs an initializer given once the UI has started', async () => {
		const initialize = vi.fn();

		await loadNeoWikiAndLetItsUiStart();
		const { onUiStart } = await import( '@/neowiki' );
		onUiStart( initialize );
		await flushPromises();

		expect( initialize ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'warns about a Property Type registered once the UI has started', async () => {
		await loadNeoWikiAndLetItsUiStart();

		( globalThis as any ).mw.hook( 'neowiki.registration' ).add( ( r: FrontendRegistrar ) => {
			r.registerPropertyType( fakeRegistration( 'too-late' ) );
		} );

		expect( ( globalThis as any ).mw.log.warn ).toHaveBeenCalledWith( expect.stringContaining( '"too-late"' ) );
	} );
} );
