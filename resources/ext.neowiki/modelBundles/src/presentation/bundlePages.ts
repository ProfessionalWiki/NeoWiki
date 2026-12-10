import { isUrlSource } from '../application/InstallRecord';

export function bundlePageUrl( name: string ): string {
	return mw.util.getUrl( `Special:DataModel/bundle/${ name }` );
}

/**
 * Where a bundle was installed from: the host of the URL, or a file.
 */
export function sourceText( source: string ): string {
	return isUrlSource( source ) ? mw.msg( 'neowiki-bundle-installed-from', new URL( source ).host ) : mw.msg( 'neowiki-bundle-installed-from-file' );
}
