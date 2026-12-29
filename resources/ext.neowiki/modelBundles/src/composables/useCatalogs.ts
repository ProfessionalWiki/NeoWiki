import { ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import { type Catalogs, readCatalogs } from '../persistence/catalogFile.ts';

interface WikiCatalogs {
	/** What the last read found, kept while they are read again; null before the first. */
	catalogs: ShallowRef<Catalogs | null>;
	readingCatalogs: Ref<boolean>;
	/** Does nothing while a read is under way. */
	loadCatalogs: () => Promise<void>;
}

export function useCatalogs( urls: readonly string[] ): WikiCatalogs {
	const catalogs = shallowRef<Catalogs | null>( null );
	const readingCatalogs = ref( false );

	async function loadCatalogs(): Promise<void> {
		if ( readingCatalogs.value ) {
			return;
		}

		readingCatalogs.value = true;
		catalogs.value = await readCatalogs( urls );
		readingCatalogs.value = false;
	}

	return { catalogs, readingCatalogs, loadCatalogs };
}
