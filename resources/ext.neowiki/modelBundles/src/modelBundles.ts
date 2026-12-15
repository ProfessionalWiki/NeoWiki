import { type Component, createMwApp, defineComponent, h, provide } from 'vue';
import { type FrontendRegistrar, mountNeoWikiApp, NeoWikiExtension, NeoWikiServices, onUiStart } from 'ext.neowiki';
import DataModelCardStatus from './components/DataModelCardStatus.vue';
import DataModelPage from './components/DataModelPage.vue';
import ModelBundlesNotice from './components/ModelBundlesNotice.vue';
import { ModelBundleServices } from './ModelBundleServices.ts';

/**
 * The component, in an app of NeoWiki's that does not provide this extension's services.
 */
function withModelBundleServices( component: Component ): Component {
	return defineComponent( {
		setup() {
			Object.entries( ModelBundleServices.getServices() ).forEach( ( [ key, service ] ) => provide( key, service ) );
			return () => h( component );
		},
	} );
}

mw.hook( 'neowiki.registration' ).add( ( registrar: FrontendRegistrar ) => {
	// Set by the page for a user who may install bundles; the notice offers the setup then.
	const setupOffered = mw.config.get( 'wgNeoWikiModelBundlesSetupOffered' ) === true;

	registrar.registerOverviewNotice( ModelBundlesNotice, setupOffered );
	registrar.registerSchemasNotice( ModelBundlesNotice, setupOffered );
	registrar.registerOverviewCardStatus( 'Special:DataModel', withModelBundleServices( DataModelCardStatus ) );
} );

onUiStart( () => {
	const dataModelPage = document.getElementById( 'ext-neowiki-data-model' );

	if ( dataModelPage !== null ) {
		const app = createMwApp( DataModelPage, {
			view: dataModelPage.dataset.mwNeowikiView ?? null,
			bundle: dataModelPage.dataset.mwNeowikiBundle ?? null,
		} );
		app.use( NeoWikiExtension.getInstance().getPinia() );
		NeoWikiServices.registerServices( app );
		ModelBundleServices.registerServices( app );
		mountNeoWikiApp( app, dataModelPage );
	}
} );
