import type { RightsFetcher } from '@/persistence/UserObjectBasedRightsFetcher';
import type { ModelBundlePermissionHints } from '../application/ModelBundlePermissionHints';

/**
 * An install record is a JSON page in the MediaWiki namespace, which takes both rights to write.
 */
export class RightsBasedModelBundlePermissionHints implements ModelBundlePermissionHints {

	public constructor( private readonly rightsFetcher: RightsFetcher ) {
	}

	public async canInstallModelBundles(): Promise<boolean> {
		const rights = await this.rightsFetcher.getRights();
		return rights.includes( 'editsitejson' ) && rights.includes( 'editinterface' );
	}

	public async canUninstallModelBundles(): Promise<boolean> {
		return await this.canInstallModelBundles() && ( await this.rightsFetcher.getRights() ).includes( 'delete' );
	}

}
