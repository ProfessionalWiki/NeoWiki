<template>
	<div
		class="ext-neowiki-gallery__body"
		:style="sizeStyle"
	>
		<CdxMessage
			v-if="errorMessage !== null"
			class="ext-neowiki-gallery__error"
			type="error"
			:inline="true"
		>
			{{ errorMessage }}
		</CdxMessage>
		<template v-else-if="items !== null">
			<ul
				v-if="items.length > 0"
				class="ext-neowiki-gallery__grid"
			>
				<li
					v-for="( item, index ) in items"
					:key="index"
					class="ext-neowiki-gallery__item"
				>
					<component
						:is="linkOf( item ) === null ? 'div' : 'a'"
						:href="linkOf( item ) ?? undefined"
						class="ext-neowiki-gallery__image-frame"
						:tabindex="linkOf( item ) === null ? undefined : -1"
						aria-hidden="true"
					>
						<img
							class="ext-neowiki-gallery__image"
							:src="item.imageUrl"
							:alt="item.title"
							loading="lazy"
						>
					</component>
					<div class="ext-neowiki-gallery__title">
						<a
							v-if="linkOf( item ) !== null"
							:href="linkOf( item ) ?? undefined"
						>{{ item.title }}</a>
						<template v-else>
							{{ item.title }}
						</template>
					</div>
					<div
						v-if="item.caption !== undefined"
						class="ext-neowiki-gallery__caption"
					>
						{{ item.caption }}
					</div>
				</li>
			</ul>
			<p
				v-else
				class="ext-neowiki-gallery__empty"
			>
				{{ $i18n( 'neowiki-gallery-empty' ).text() }}
			</p>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue';
import { CdxMessage } from '@wikimedia/codex';
import type { SparqlQueryRunner } from '@/application/SparqlQueryRunner.ts';
import { galleryItemsFromSparqlResults, type GalleryItem } from '@/presentation/galleryItems.ts';

/**
 * Fills a {{#gallery}} placeholder: runs its SPARQL query for the reader and shows a grid of the images it finds.
 */
const props = defineProps<{
	query: string;
	queryRunner: SparqlQueryRunner;
	/** Width of each thumbnail in pixels; the stylesheet's default without one. */
	size?: number;
}>();

const sizeStyle = computed( (): Record<string, string> =>
	props.size === undefined ? {} : { '--ext-neowiki-gallery-size': `${ props.size }px` } );

const items = shallowRef<GalleryItem[] | null>( null );
const errorMessage = ref<string | null>( null );

function linkOf( item: GalleryItem ): string | null {
	if ( item.pageName !== undefined ) {
		return mw.util.getUrl( item.pageName );
	}
	if ( item.subjectId !== undefined ) {
		return mw.util.getUrl( 'Special:Subject/' + item.subjectId );
	}
	return null;
}

onMounted( async () => {
	try {
		const found = galleryItemsFromSparqlResults( await props.queryRunner.run( props.query ) );

		if ( found === null ) {
			errorMessage.value = mw.message( 'neowiki-gallery-error-missing-columns' ).text();
			return;
		}

		items.value = found;
	} catch ( error ) {
		console.error( 'Gallery query failed:', error );
		errorMessage.value = mw.message(
			'neowiki-gallery-error-query-failed',
			error instanceof Error ? error.message : String( error )
		).text();
	}
} );
</script>

<style lang="less">
@import ( reference ) '@wikimedia/codex-design-tokens/theme-wikimedia-ui.less';

.ext-neowiki-gallery {
	margin-bottom: @spacing-100;
	color: @color-base;

	&__grid {
		display: grid;
		/* Each column as wide as the thumbnail size, and no wider than the page on a narrow screen. */
		grid-template-columns: repeat( auto-fill, min( 100%, var( --ext-neowiki-gallery-size, 10rem ) ) );
		gap: @spacing-100;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	&__item {
		display: flex;
		flex-direction: column;
		margin: 0;
		border: @border-subtle;
		border-radius: @border-radius-base;
		background-color: @background-color-base;
		overflow: hidden;
	}

	&__image-frame {
		display: block;
		aspect-ratio: 1;
		background-color: @background-color-interactive-subtle;
	}

	&__image {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	&__title,
	&__caption {
		padding: 0 @spacing-75;
		font-size: @font-size-small;
		line-height: @line-height-small;
		overflow-wrap: anywhere;
	}

	&__title {
		padding-top: @spacing-50;
	}

	&__caption {
		color: @color-subtle;
	}

	&__item > :last-child {
		padding-bottom: @spacing-50;
	}

	&__empty {
		color: @color-subtle;
		font-size: @font-size-small;
	}
}
</style>
