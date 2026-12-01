import { canonicalPropertyName, propertyNameProblemBeside } from '@/domain/propertyNameRules.ts';
import { propertyNameProblemMessage } from '@/components/SchemaEditor/propertyNameProblemMessage.ts';

/**
 * Why a property cannot take the name typed for it, or null. What is typed is stored in its canonical form, so only the
 * name the property had when the field opened can be spelled otherwise.
 */
export function typedPropertyNameError( typed: string, openedName: string, otherPropertyNames: readonly string[] ): string | null {
	const name = canonicalPropertyName( typed );

	if ( name === '' ) {
		return mw.message( 'neowiki-property-editor-name-required' ).text();
	}

	if ( otherPropertyNames.includes( name ) ) {
		return mw.message( 'neowiki-property-editor-name-taken', name ).text();
	}

	const problem = propertyNameProblemBeside( typed === openedName ? openedName : name, otherPropertyNames );

	return problem === null ? null : propertyNameProblemMessage( problem );
}
