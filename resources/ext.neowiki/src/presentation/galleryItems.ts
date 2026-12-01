import type { SparqlResults } from '@/application/SparqlQueryRunner';

export interface GalleryItem {
	title: string;
	imageUrl: string;
	caption?: string;
	pageName?: string;
	subjectId?: string;
}

const SUBJECT_IRI_PATTERN = /\/entity\/(s[0-9A-Za-z]{14})$/;

/**
 * One item per result row holding a title and an image, from the columns a {{#gallery}} query selects: title and
 * image, and optionally caption, page (the name of the page to link to) and item (the Subject IRI to link to where
 * no page is named). Null when the query selects no title or no image.
 */
export function galleryItemsFromSparqlResults( results: SparqlResults ): GalleryItem[] | null {
	const vars = results.head.vars;

	if ( !vars.includes( 'title' ) || !vars.includes( 'image' ) ) {
		return null;
	}

	const items: GalleryItem[] = [];

	for ( const row of results.results.bindings ) {
		const title = row.title?.value;
		const imageUrl = row.image?.value;

		if ( title === undefined || title === '' || imageUrl === undefined || imageUrl === '' ) {
			continue;
		}

		const item: GalleryItem = { title, imageUrl };
		const subjectId = row.item?.value.match( SUBJECT_IRI_PATTERN )?.[ 1 ];

		if ( row.caption?.value ) {
			item.caption = row.caption.value;
		}
		if ( row.page?.value ) {
			item.pageName = row.page.value;
		}
		if ( subjectId !== undefined ) {
			item.subjectId = subjectId;
		}

		items.push( item );
	}

	return items;
}
