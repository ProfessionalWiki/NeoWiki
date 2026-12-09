export function bundlePageUrl( name: string ): string {
	return mw.util.getUrl( `Special:DataModel/bundle/${ name }` );
}

export function hostOf( url: string ): string {
	return new URL( url ).host;
}

/**
 * The last part of the URL's path, which names the file there; the whole URL when its path ends in a slash.
 */
export function fileNameOf( url: string ): string {
	const path = new URL( url ).pathname;
	return decodeURIComponent( path.slice( path.lastIndexOf( '/' ) + 1 ) ) || url;
}
