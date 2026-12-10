import { describe, expect, it } from 'vitest';
import { luaModulePageName } from '@/presentation/viewTypeChoices';
import { setupMwMock } from '../VueTestHelpers';

const MODULE_NAMESPACE = 828;

function onAWikiWith( config: Record<string, unknown> = {} ): void {
	setupMwMock( { config: { wgNamespaceIds: { module: MODULE_NAMESPACE, modul: MODULE_NAMESPACE, help: 12 }, ...config } } );
}

describe( 'luaModulePageName', () => {

	it( 'capitalizes the first letter, as the wiki does for the Module namespace', () => {
		onAWikiWith();

		expect( luaModulePageName( 'companyCard' ) ).toBe( 'CompanyCard' );
	} );

	it( 'reads underscores as spaces', () => {
		onAWikiWith();

		expect( luaModulePageName( ' Company_card ' ) ).toBe( 'Company card' );
	} );

	it( 'leaves out the Module namespace typed before the name, by any of its names', () => {
		onAWikiWith();

		expect( luaModulePageName( 'Module:Cards/Company' ) ).toBe( 'Cards/Company' );
		expect( luaModulePageName( 'modul: CompanyCard' ) ).toBe( 'CompanyCard' );
	} );

	it( 'keeps the name of another namespace typed before it', () => {
		onAWikiWith();

		expect( luaModulePageName( 'Help:CompanyCard' ) ).toBe( 'Help:CompanyCard' );
	} );

	it( 'keeps the first letter where the Module namespace is case-sensitive', () => {
		onAWikiWith( { wgCaseSensitiveNamespaces: [ MODULE_NAMESPACE ] } );

		expect( luaModulePageName( 'companyCard' ) ).toBe( 'companyCard' );
	} );

} );
