import { inject, type App } from 'vue';
import { MediaWikiPageSaver } from '@/persistence/MediaWikiPageSaver';
import { NeoWikiExtension } from '@/NeoWikiExtension';
import type { PageRevisionSaver } from '@/persistence/PageSaver';
import type { ModelBundlePermissionHints } from './application/ModelBundlePermissionHints.ts';
import type { DataModelRepository, InstallRecordRepository } from './application/DataModelRepository.ts';
import { RightsBasedModelBundlePermissionHints } from './persistence/RightsBasedModelBundlePermissionHints.ts';
import { RestDataModelRepository } from './persistence/RestDataModelRepository.ts';
import { MediaWikiInstallRecordRepository } from './persistence/MediaWikiInstallRecordRepository.ts';
import type { ActionApi } from './persistence/ActionApi.ts';

export enum ModelBundleService {
	ModelBundlePermissionHints = 'ModelBundlePermissionHints',
	DataModelRepository = 'DataModelRepository',
	InstallRecordRepository = 'InstallRecordRepository',
	PageSaver = 'ModelBundlesPageSaver'
}

export class ModelBundleServices {

	public static registerServices( app: App ): void {
		Object.entries( ModelBundleServices.getServices() ).forEach( ( [ key, service ] ) => {
			app.provide( key, service );
		} );
	}

	public static getServices(): Record<string, unknown> {
		const neoWiki = NeoWikiExtension.getInstance();
		const mediaWiki = neoWiki.getMediaWiki();
		const actionApi = newActionApi( mediaWiki );

		return {
			[ ModelBundleService.ModelBundlePermissionHints ]: new RightsBasedModelBundlePermissionHints(
				neoWiki.getUserObjectBasedRightsFetcher(),
			),
			[ ModelBundleService.DataModelRepository ]: new RestDataModelRepository(
				mediaWiki.util.wikiScript( 'rest' ),
				neoWiki.newHttpClient(),
				neoWiki.getSchemaRepository(),
				new MediaWikiPageSaver( mediaWiki ),
				actionApi,
			),
			[ ModelBundleService.InstallRecordRepository ]: new MediaWikiInstallRecordRepository( actionApi ),
			[ ModelBundleService.PageSaver ]: new MediaWikiPageSaver( mediaWiki ),
		};
	}

	public static getModelBundlePermissionHints(): ModelBundlePermissionHints {
		return inject( ModelBundleService.ModelBundlePermissionHints ) as ModelBundlePermissionHints;
	}

	public static getDataModelRepository(): DataModelRepository {
		return inject( ModelBundleService.DataModelRepository ) as DataModelRepository;
	}

	public static getInstallRecordRepository(): InstallRecordRepository {
		return inject( ModelBundleService.InstallRecordRepository ) as InstallRecordRepository;
	}

	/** For the wiki's settings on MediaWiki:NeoWiki, which the setup asks for. */
	public static getPageSaver(): PageRevisionSaver {
		return inject( ModelBundleService.PageSaver ) as PageRevisionSaver;
	}

}

function newActionApi( mediaWiki: typeof mw ): ActionApi {
	const api = new mediaWiki.Api();

	return {
		get: ( parameters ) => api.get( parameters ),
		post: ( parameters ) => api.post( parameters ),
		postWithEditToken: ( parameters ) => api.postWithEditToken( parameters ),
	};
}
