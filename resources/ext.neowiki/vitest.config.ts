import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig( viteConfig, defineConfig( {
	test: {
		environment: 'jsdom',
		globals: true,
		coverage: {
			provider: 'v8',
			include: [ 'src', 'modelBundles/src' ],
			reporter: [ 'text', 'json-summary', 'json' ],
			reportOnFailure: true,
		},
	},
} ) );
