import { isUrlSource } from '../application/InstallRecord';

export function bundlePageUrl( name: string ): string {
	return mw.util.getUrl( `Special:DataModel/bundle/${ name }` );
}

/**
 * Where a bundle was installed from: the host of the URL, or a file.
 */
export function sourceText( source: string ): string {
	return isUrlSource( source ) ? mw.msg( 'neowiki-bundle-page-from', new URL( source ).host ) : mw.msg( 'neowiki-bundle-page-from-file' );
}

/**
 * The last part of the URL's path, which names the file there; the whole URL when its path ends in a slash.
 */
export function fileNameOf( url: string ): string {
	const path = new URL( url ).pathname;
	return decodeURIComponent( path.slice( path.lastIndexOf( '/' ) + 1 ) ) || url;
}
